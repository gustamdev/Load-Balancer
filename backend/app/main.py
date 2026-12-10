"""Réplica da loja de esporte.

Rodamos 3 cópias idênticas deste app (A, B, C), cada uma numa porta. Isso é
escala horizontal: em vez de uma máquina maior, várias iguais atrás de um
balanceador. Cada resposta leva o header `X-Instance` para você ver qual
réplica atendeu.

Para dar aula, a réplica aceita "falhas injetadas" em `POST /api/_fault`:
- down:  responde 503 em tudo (o health check vai tirá-la da rotação);
- slow:  soma `latency_ms` a toda requisição (least_connections desvia dela);
- flaky: devolve 500 com probabilidade `error_rate` (o retry do LB esconde isso).
"""

import asyncio
import os
import random
import secrets
import time
from typing import Literal

from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.middleware.trustedhost import TrustedHostMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

INSTANCE_ID = os.getenv("INSTANCE_ID", "A")
ALLOWED_HOSTS = os.getenv("ALLOWED_HOSTS", "127.0.0.1,localhost").split(",")
MAX_BODY_BYTES = 64 * 1024
STARTED = time.monotonic()

PRODUCTS = {
    p["id"]: p
    for p in [
        {"id": "runner-01", "name": "Tênis de Corrida", "category": "running", "price": 799.9, "color": "#ffffff", "accent": "#111111", "stock": 12},
        {"id": "court-02", "name": "Tênis de Basquete", "category": "basketball", "price": 899.9, "color": "#111111", "accent": "#ffffff", "stock": 8},
        {"id": "trail-03", "name": "Tênis de Trilha", "category": "trail", "price": 949.9, "color": "#3d4a3a", "accent": "#e8e8e8", "stock": 5},
        {"id": "street-04", "name": "Tênis Casual", "category": "lifestyle", "price": 599.9, "color": "#e8e2d6", "accent": "#111111", "stock": 20},
        {"id": "tee-05", "name": "Camiseta Técnica", "category": "apparel", "price": 199.9, "color": "#1d1d1d", "accent": "#f2f2f2", "stock": 40},
        {"id": "short-06", "name": "Short de Corrida", "category": "apparel", "price": 179.9, "color": "#f2f2f2", "accent": "#111111", "stock": 30},
    ]
}


class Fault(BaseModel):
    mode: Literal["none", "down", "slow", "flaky"] = "none"
    latency_ms: int = Field(0, ge=0, le=10_000)
    error_rate: float = Field(0.0, ge=0.0, le=1.0)


class CartItem(BaseModel):
    id: str
    qty: int = Field(1, ge=1, le=99)


class CheckoutIn(BaseModel):
    items: list[CartItem] = Field(min_length=1, max_length=50)


fault = Fault()
inflight = 0  # requisições em andamento nesta réplica (o LB tem a sua própria contagem)

app = FastAPI(title=f"LB Lab replica {INSTANCE_ID}")


async def injected_fault(path: str):
    """Devolve uma resposta de falha, ou None para seguir normalmente."""
    if path == "/api/_fault":  # o controle de falhas nunca falha, senão não dá para desligar
        return None
    if fault.mode == "down":
        return JSONResponse({"instance": INSTANCE_ID, "detail": "replica down (fault injection)"}, 503)
    if fault.mode == "slow":
        await asyncio.sleep(fault.latency_ms / 1000)
    # Health fica de fora do flaky: senão a réplica "pisca" fora do pool e o retry não aparece.
    if fault.mode == "flaky" and path != "/api/health" and random.random() < fault.error_rate:
        return JSONResponse({"instance": INSTANCE_ID, "detail": "random failure (fault injection)"}, 500)
    return None


def body_too_big(request: Request):
    """Recusa corpo grande antes de ler. Sem Content-Length (chunked) não dá para saber: recusa também."""
    if "transfer-encoding" in request.headers:
        return JSONResponse({"detail": "Content-Length required"}, 411)
    if int(request.headers.get("content-length") or 0) > MAX_BODY_BYTES:
        return JSONResponse({"detail": "body too large"}, 413)
    return None


class FaultAndInstanceHeader:
    """Middleware ASGI puro. O `@app.middleware("http")` do Starlette (BaseHTTPMiddleware)
    cria task e stream extras por requisição; aqui isso pesava na latência sob carga."""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)

        async def send_with_instance(message):
            if message["type"] == "http.response.start":
                message["headers"] = [*message.get("headers", []), (b"x-instance", INSTANCE_ID.encode())]
            await send(message)

        global inflight
        inflight += 1
        try:
            early = body_too_big(Request(scope)) or await injected_fault(scope["path"])
            await (early or self.app)(scope, receive, send_with_instance)
        finally:
            inflight -= 1


@app.get("/api/health")
async def health():
    # -1: não conta o próprio health check
    return {"instance": INSTANCE_ID, "status": "ok", "uptime_s": round(time.monotonic() - STARTED, 1), "inflight": inflight - 1}


@app.get("/api/products")
async def list_products():
    return {"instance": INSTANCE_ID, "items": list(PRODUCTS.values())}


@app.get("/api/products/{product_id}")
async def get_product(product_id: str):
    if product_id not in PRODUCTS:
        raise HTTPException(404, "product not found")
    return {**PRODUCTS[product_id], "instance": INSTANCE_ID}


@app.post("/api/cart/checkout")
async def checkout(body: CheckoutIn):
    unknown = [i.id for i in body.items if i.id not in PRODUCTS]
    if unknown:
        raise HTTPException(404, f"unknown products: {', '.join(unknown)}")
    await asyncio.sleep(0.08)  # simula gravar o pedido
    total = round(sum(PRODUCTS[i.id]["price"] * i.qty for i in body.items), 2)
    return {"instance": INSTANCE_ID, "order_id": f"ord_{secrets.token_hex(4)}", "total": total}


@app.get("/api/work")
async def work(ms: int = Query(50, ge=0, le=2000)):
    await asyncio.sleep(ms / 1000)
    return {"instance": INSTANCE_ID, "slept_ms": ms}


@app.post("/api/_fault")
async def set_fault(body: Fault):
    global fault
    fault = body
    return fault


# Adicionado por último = roda primeiro: Host estranho (DNS rebinding) nem chega nas rotas.
app.add_middleware(FaultAndInstanceHeader)
app.add_middleware(TrustedHostMiddleware, allowed_hosts=ALLOWED_HOSTS)
