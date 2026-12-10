# LB Lab backend

Three identical FastAPI replicas of a fictional sports store sit behind a load balancer written in Python, so you can see how one works.
The contract with the frontend is `docs/api/contract.md`. Do not change endpoint shapes without updating it.

## Run

Everything (3 replicas, the LB and the frontend), stopped with Ctrl+C:

```bash
./start.sh
```

Backend only (from `backend/`, needs `uv` and Python >= 3.11):

```bash
uv sync --locked
INSTANCE_ID=A uv run uvicorn app.main:app --port 8001 &
INSTANCE_ID=B uv run uvicorn app.main:app --port 8002 &
INSTANCE_ID=C uv run uvicorn app.main:app --port 8003 &
uv run uvicorn lb.main:app --port 8000
```

Tests (no network: replicas are faked with `httpx.MockTransport`):

```bash
cd backend && uv run pytest -q
```

Environment variables:

| Var | Default | Used by |
|---|---|---|
| `INSTANCE_ID` | `A` | replica |
| `LB_BACKENDS` | `A=http://127.0.0.1:8001,B=http://127.0.0.1:8002,C=http://127.0.0.1:8003` | LB |
| `LB_SELF_URL` | `http://127.0.0.1:8000` | simulator (sends its load through the LB) |
| `ALLOWED_HOSTS` | `127.0.0.1,localhost` | LB and replicas (`Host` header allowlist) |

## Architecture

```
browser ──> Vite :5173 ──/api,/lb──> LB :8000 ──> replica A :8001
                                         │   ├──> replica B :8002
                                         │   └──> replica C :8003
                                         └── health check every 2 s (GET /api/health)
```

| File | What it teaches |
|---|---|
| `backend/app/main.py` | The replica: store API, `X-Instance` header, fault injection (`down`, `slow`, `flaky`). |
| `backend/lb/strategies.py` | The five strategies. Pure classes with `pick(candidates, client_key)`. |
| `backend/lb/main.py` | The reverse proxy: filter candidates, pick, forward, retry on another replica, trace. Also the active health check. |
| `backend/lb/state.py` | In-memory state: backends, counters, ring buffers (`deque(maxlen=...)`), p95, per-second timeseries. |
| `backend/lb/admin.py` | `/lb/*` admin API and the one-click scenarios. |
| `backend/lb/simulator.py` | Built-in load generator with a semaphore for concurrency and fake clients via `X-Client-Id`. |

Request flow in the proxy: candidates = healthy and enabled and not yet tried. The strategy picks one and the LB forwards the request (3 s timeout).
A connect error, a timeout or a 5xx counts as a failure, and the LB tries a different replica, up to `retries` times.
The LB retries only idempotent methods (GET, HEAD, PUT, DELETE, OPTIONS).
Each attempt becomes a span in the trace, so the waterfall shows the failed attempt and then the retry.

Health check: 2 consecutive failures mark a replica unhealthy, and 1 success marks it healthy again. Between the moment a replica dies and the second failed check, real requests still reach it, and the retry hides those failures from the user. `node_down` shows exactly this.

Idempotency lesson: a timeout does not mean the replica did nothing. It may have saved the order and then been too slow to answer.
If the LB retried `POST /api/cart/checkout`, one click could create two orders. So for POST and PATCH the LB returns the failure as is, and the trace shows a single attempt.
Real systems make POST safe to retry with an `Idempotency-Key` header that the server deduplicates. This lab does not.

Drain: `PATCH /lb/backends/B {"enabled": false}` takes B out of rotation without stopping it. Requests already in flight finish normally.

## What each strategy teaches

| Strategy | Idea | When it fails |
|---|---|---|
| `round_robin` | A, B, C, A, B, C... | Replicas of different speed get the same load. |
| `least_connections` | Fewest in-flight requests wins; ties rotate. A slow replica holds connections longer, so it gets less traffic. | Under very low load everything ties and it acts like round robin. |
| `weighted` | Smooth weighted round robin (nginx). 5:3:1 gives exactly 50/30/10 over 90 picks, interleaved instead of in bursts. | Weights are static, so they do not react to a replica getting slow. |
| `ip_hash` | Same client goes to the same replica (sticky sessions). Rendezvous hashing: when a replica dies, only its own clients move. The score uses blake2b, because CRC32 is linear and similar ids such as `client-1`, `client-2` left one replica empty. | A few heavy clients can overload one replica. |
| `random` | Coin toss. Close to round robin at volume. | Short bursts can be uneven. |

## Scenarios

`POST /lb/scenarios/{name}`. Each one first resets to `baseline` (no faults, all enabled, weight 1, round robin) and then applies its change.

| Name | Change | Watch |
|---|---|---|
| `baseline` | none | even rotation |
| `node_down` | B `down` | retries go up, then B goes unhealthy after about 4 s |
| `slow_node` | C `slow` 400 ms + `least_connections` | C receives less traffic |
| `flaky_node` | A `flaky` 30% | retries hide the 500s (health checks are exempt from `flaky`, so A stays in the pool) |
| `weighted` | A=5 B=3 C=1 + `weighted` | 5:3:1 split |
| `sticky` | `ip_hash` | each `X-Client-Id` always lands on the same replica |

## curl examples

```bash
LB=http://127.0.0.1:8000
curl -si $LB/api/products | grep -i '^x-'           # X-Instance, X-Trace-Id, X-LB-Strategy, X-LB-Attempts
curl -s -X POST $LB/lb/scenarios/node_down -H 'content-type: application/json' -d '{}'
curl -s $LB/lb/state
curl -s "$LB/lb/events?limit=5"
curl -s -X PUT $LB/lb/strategy -H 'content-type: application/json' -d '{"strategy":"least_connections"}'
curl -s -X PUT $LB/lb/config -H 'content-type: application/json' -d '{"retries":2}'
curl -s -X PATCH $LB/lb/backends/C -H 'content-type: application/json' -d '{"weight":3}'
curl -s -X POST $LB/lb/backends/A/fault -H 'content-type: application/json' -d '{"mode":"slow","latency_ms":300}'
curl -s -X POST $LB/lb/simulate -H 'content-type: application/json' \
  -d '{"requests":200,"concurrency":20,"path":"/api/work?ms=40","clients":50}'
curl -s $LB/lb/simulate/s_1
curl -s "$LB/lb/traces?limit=1"
curl -s $LB/lb/timeseries
curl -s -X POST $LB/lb/reset -H 'content-type: application/json' -d '{}'
curl -s -X POST $LB/api/cart/checkout -H 'content-type: application/json' -d '{"items":[{"id":"runner-01","qty":1}]}'
```

## Local hardening

- No CORS: the Vite dev server proxies `/api` and `/lb`, so the browser never makes a cross-origin call.
- Every write to `/lb/*` (POST, PUT, PATCH, DELETE) requires `Content-Type: application/json`, or the LB returns 415. Body-less actions such as `/lb/reset` and `/lb/scenarios/{name}` send `{}`.
  A malicious page can send a "simple" cross-site POST (form or text/plain) to localhost. A JSON content type forces a CORS preflight, and that preflight fails.
- The LB and the replicas accept only `Host: 127.0.0.1` or `localhost` (`ALLOWED_HOSTS`). Any other host gets 400, which blocks DNS rebinding.
- Request bodies are capped at 64 KiB (413). A body with no `Content-Length` (chunked) gets 411. A checkout accepts at most 50 items.
- The LB drops client-sent `X-Forwarded-For` and `X-Trace-Id`, along with hop-by-hop headers and any header named in `Connection`, before it sets its own values.
- All servers bind `127.0.0.1`. `uv sync --locked` installs exactly `uv.lock`. `exclude-newer` in `pyproject.toml` ignores releases from the last 7 days before the lock date.

## Performance notes

The LB is one Python process that is both an HTTP server and an HTTP client, so under load it is CPU-bound. Two cheap fixes made on 2026-12-09, measured with `/api/work?ms=40` at concurrency 20 on a heavily loaded machine. LB p50 divided by direct p50 went from a median of about 1.2x to about 0.9x (6 interleaved runs each), and replica CPU per request fell by about 45%:

- Middlewares are plain ASGI classes, not `@app.middleware("http")`. Starlette's `BaseHTTPMiddleware` adds an extra task and stream per request.
- The shared proxy `httpx.AsyncClient` allows 256 connections, which is above the simulator's concurrency cap of 200, but keeps only 20 in keep-alive. For every request, httpcore scans and polls every pooled connection, so the old 100 keep-alive connections cost milliseconds of CPU per request.
- Health checks have their own small client. If they shared the proxy pool, under load a check would wait in the queue, hit its 1 s timeout, and mark a healthy replica unhealthy.

What is left: the simulator runs inside the LB process and competes for the same CPU, and only one worker is possible because state lives in memory.

## Limits (on purpose)

- State is in memory and lives in one process. Restarting the LB clears it. This is fine for a lab, but a real LB with several instances needs shared state.
- `X-Client-Id` is trusted as given, so any client can choose its own sticky replica. This is fine for a lab, but do not do it in production.
- The admin API has no auth. Run it only on localhost.
