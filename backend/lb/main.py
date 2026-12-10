"""Balanceador de carga (reverse proxy) didático, porta 8000.

Fluxo de uma requisição `/api/*`:
1. filtra os candidatos: réplicas saudáveis e habilitadas;
2. a estratégia ativa escolhe uma (lb/strategies.py);
3. repassa a requisição; se der erro de conexão, timeout (3 s) ou 5xx,
   tenta de novo em OUTRA réplica (até `retries` vezes), mas só se o método
   for idempotente: repetir um POST de checkout pode criar 2 pedidos;
4. devolve a resposta com headers de diagnóstico e grava um trace.

Em paralelo, um health check ativo chama `GET /api/health` em cada réplica a
cada 2 s: 2 falhas seguidas tiram a réplica do pool, 1 sucesso a devolve.
"""

import asyncio
import os
import secrets
import time
from contextlib import asynccontextmanager

import httpx
from fastapi import FastAPI, Request, Response
from fastapi.middleware.trustedhost import TrustedHostMiddleware
from fastapi.responses import JSONResponse

from lb.admin import router as admin_router
from lb.state import state

HEALTH_INTERVAL_S = 2.0
HEALTH_TIMEOUT_S = 1.0
UNHEALTHY_AFTER = 2
UPSTREAM_TIMEOUT_S = 3.0
MAX_BODY_BYTES = 64 * 1024
ALLOWED_HOSTS = os.getenv("ALLOWED_HOSTS", "127.0.0.1,localhost").split(",")
# Idempotente = repetir dá o mesmo resultado. Só esses podem ser retentados com segurança.
IDEMPOTENT = {"GET", "HEAD", "PUT", "DELETE", "OPTIONS"}
# Headers que valem só para um salto (cliente->LB); o httpx monta os seus para LB->réplica.
HOP_HEADERS = {"host", "content-length", "connection", "keep-alive", "transfer-encoding", "upgrade",
               "te", "trailer", "proxy-authorization", "proxy-connection"}
# Estes o LB escreve; se o cliente mandar, é tentativa de falsificar origem ou trace.
LB_OWNED_HEADERS = {"x-forwarded-for", "x-trace-id"}


async def check(backend, client):
    started = time.perf_counter()
    try:
        r = await client.get(f"{backend.url}/api/health", timeout=HEALTH_TIMEOUT_S)
        ok = r.status_code == 200
    except httpx.HTTPError:
        ok = False
    backend.last_check_ms = round((time.perf_counter() - started) * 1000, 1)
    if ok:
        backend.consecutive_failures = 0
        if not backend.healthy:
            backend.healthy = True
            state.event("health", f"Backend {backend.id} marked healthy")
        return
    backend.consecutive_failures += 1
    # Exigir 2 falhas evita tirar do pool uma réplica que só soluçou uma vez.
    if backend.healthy and backend.consecutive_failures >= UNHEALTHY_AFTER:
        backend.healthy = False
        state.event("health", f"Backend {backend.id} marked unhealthy ({backend.consecutive_failures} failures)")


async def health_loop():
    # Client próprio: se dividisse o pool com o tráfego, sob carga o check esperaria na fila,
    # estouraria o timeout de 1 s e marcaria uma réplica saudável como unhealthy.
    async with httpx.AsyncClient() as client:
        while True:
            await asyncio.gather(*(check(b, client) for b in state.backends))
            await asyncio.sleep(HEALTH_INTERVAL_S)


@asynccontextmanager
async def lifespan(app):
    # Um client só, reaproveitando conexões (keep-alive) para todas as réplicas.
    # max_connections acima do teto do simulador (200), senão a espera no pool vira timeout/502.
    # Keep-alive pequeno de propósito: a cada requisição o httpcore percorre e testa todas as
    # conexões guardadas; com 100 em keep-alive isso custava ms de CPU por requisição.
    state.client = httpx.AsyncClient(
        timeout=UPSTREAM_TIMEOUT_S, limits=httpx.Limits(max_connections=256, max_keepalive_connections=20)
    )
    task = asyncio.create_task(health_loop())
    yield
    task.cancel()
    await state.client.aclose()


app = FastAPI(title="LB Lab load balancer", lifespan=lifespan)
app.include_router(admin_router)
# Sem CORS: o Vite faz proxy de /api e /lb, então o navegador nunca sai da própria origem.


class BodyLimit:
    """Recusa corpo grande antes de ler. Sem Content-Length (chunked) não dá para saber: recusa também.
    ASGI puro: o `@app.middleware("http")` (BaseHTTPMiddleware) custa uma task extra por requisição."""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] == "http":
            headers = Request(scope).headers
            if "transfer-encoding" in headers:
                return await JSONResponse({"detail": "Content-Length required"}, 411)(scope, receive, send)
            if int(headers.get("content-length") or 0) > MAX_BODY_BYTES:
                return await JSONResponse({"detail": "body too large"}, 413)(scope, receive, send)
        await self.app(scope, receive, send)


app.add_middleware(BodyLimit)
# Adicionado por último = roda primeiro. Host fora da lista (DNS rebinding) leva 400 antes de tudo.
app.add_middleware(TrustedHostMiddleware, allowed_hosts=ALLOWED_HOSTS)


def ms_since(t0):
    return round((time.perf_counter() - t0) * 1000, 1)


@app.api_route("/api/{path:path}", methods=["GET", "POST", "PUT", "PATCH", "DELETE"])
async def proxy(path: str, request: Request):
    t0 = time.perf_counter()
    trace_id = f"t_{secrets.token_hex(3)}"
    client_ip = request.client.host if request.client else "unknown"
    # O simulador finge muitos clientes mandando X-Client-Id; sem ele, vale o IP.
    client_key = request.headers.get("x-client-id") or client_ip
    body = await request.body()
    # Connection pode listar outros headers de um salto só ("Connection: x-foo").
    per_hop = {h.strip().lower() for h in request.headers.get("connection", "").split(",")}
    drop = HOP_HEADERS | LB_OWNED_HEADERS | per_hop
    headers = {k: v for k, v in request.headers.items() if k.lower() not in drop}
    headers.update({"X-Forwarded-For": client_ip, "X-Trace-Id": trace_id})
    target = f"/api/{path}" + (f"?{request.url.query}" if request.url.query else "")

    attempts, spans, tried = [], [], set()
    upstream, chosen = None, None
    for _ in range(state.retries + 1):
        candidates = [b for b in state.backends if b.available and b.id not in tried]
        if not candidates:
            break
        s = time.perf_counter()
        chosen = state.picker.pick(candidates, client_key)
        spans.append({"name": "lb.select", "start_ms": round((s - t0) * 1000, 1), "dur_ms": ms_since(s)})
        tried.add(chosen.id)

        s = time.perf_counter()
        chosen.inflight += 1  # least_connections lê este número
        try:
            upstream = await state.client.request(request.method, chosen.url + target, content=body, headers=headers)
            error = f"HTTP {upstream.status_code}" if upstream.status_code >= 500 else None
        except httpx.HTTPError as exc:
            upstream, error = None, type(exc).__name__
        finally:
            chosen.inflight -= 1
        dur = ms_since(s)

        chosen.total += 1
        chosen.errors += error is not None
        chosen.latencies.append(dur)
        attempts.append({"backend": chosen.id, "status": upstream.status_code if upstream else None, "ms": dur, "error": error})
        spans.append({"name": f"upstream {chosen.id}", "start_ms": round((s - t0) * 1000, 1), "dur_ms": dur})
        if error is None or request.method not in IDEMPOTENT:
            break  # POST/PATCH: a réplica pode ter gravado antes de falhar; repetir duplicaria

    if not attempts:
        response = JSONResponse({"detail": "no healthy backend"}, 503)
    elif upstream is None:  # última tentativa nem conectou
        response = JSONResponse({"detail": f"upstream error: {attempts[-1]['error']}"}, 502)
    else:
        response = Response(upstream.content, upstream.status_code, media_type=upstream.headers.get("content-type"))

    backend_id = attempts[-1]["backend"] if attempts else None
    response.headers.update({
        "X-Instance": backend_id or "none",
        "X-Trace-Id": trace_id,
        "X-LB-Strategy": state.strategy,
        "X-LB-Attempts": str(len(attempts)),
    })
    state.record({
        "trace_id": trace_id, "ts": round(time.time(), 3), "method": request.method, "path": target,
        "client": client_key, "status": response.status_code, "backend": backend_id,
        "strategy": state.strategy, "attempts": attempts, "spans": spans, "total_ms": ms_since(t0),
    })
    return response
