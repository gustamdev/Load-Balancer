# LB Lab — contract (source of truth for backend and frontend)

Learning app: a fictional store of sports shoes and clothes served by 3 FastAPI replicas behind a
didactic load balancer written in Python. A React admin panel shows the balancer live.
The store has no brand name. Shop visual language: monochrome (black, white, grays); the admin panel keeps its own dark look. See `docs/design/redesign-spec.md`.

## Processes and ports

| Process | Port | Command |
|---|---|---|
| backend replica A | 8001 | `INSTANCE_ID=A PORT=8001 uv run uvicorn app.main:app --port 8001` (cwd `backend/`) |
| backend replica B | 8002 | same, `INSTANCE_ID=B` |
| backend replica C | 8003 | same, `INSTANCE_ID=C` |
| load balancer | 8000 | `uv run uvicorn lb.main:app --port 8000` (cwd `backend/`) |
| frontend (Vite) | 5173 | `npm run dev` (cwd `frontend/`), proxies `/api` and `/lb` to `http://127.0.0.1:8000` |

`start.sh` at repo root starts all of it; Ctrl+C stops all.
Python: `backend/pyproject.toml`, managed by `uv`, Python >= 3.11. Deps: fastapi, uvicorn, httpx.

## Replica API (each of 8001-8003; only the LB calls it)

Every response carries header `X-Instance: <id>`.

- `GET /api/health` → `{"instance":"A","status":"ok","uptime_s":12.3,"inflight":0}`. Returns 503 when the replica is in fault mode `down`.
- `GET /api/products` → `{"instance":"A","items":[Product...]}`
  Product: `{"id":"runner-01","name":"Tênis de Corrida","category":"running","price":799.9,"color":"#ffffff","accent":"#111111","stock":12}` — 6 fixed products.
- `GET /api/products/{id}` → Product + `"instance"`; 404 if unknown.
- `POST /api/cart/checkout` body `{"items":[{"id":"runner-01","qty":1}]}` → `{"instance":"A","order_id":"ord_xxx","total":799.9}`. Simulated work ~80 ms.
- `GET /api/work?ms=50` → sleeps `ms` (max 2000) and returns `{"instance":"A","slept_ms":50}`. Used by load tests.
- `POST /api/_fault` body `{"mode":"none"|"down"|"slow"|"flaky","latency_ms":0,"error_rate":0.0}` → current fault state. `slow` adds latency_ms to every request; `flaky` returns 500 with probability error_rate; `down` returns 503 on everything except `/api/_fault`.

## Load balancer API (port 8000)

### Proxy
Any `/api/*` request is forwarded to one healthy replica chosen by the active strategy.
Response gets extra headers: `X-Instance`, `X-Trace-Id`, `X-LB-Strategy`, `X-LB-Attempts`.
If the chosen replica fails (connect error, timeout 3 s, or 5xx) the LB retries once on another
healthy replica (configurable `retries`, default 1). Only idempotent methods (GET, HEAD, PUT, DELETE, OPTIONS) are retried; POST/PATCH fail fast. No healthy replica → 503 `{"detail":"no healthy backend"}`.

### Strategies
`round_robin`, `least_connections`, `weighted` (smooth weighted round robin, weights per backend),
`ip_hash` (hash of client IP, or header `X-Client-Id` if present so the simulator can fake many clients),
`random`.

### Health checks
Every 2 s the LB calls `GET /api/health` on each backend (timeout 1 s). 2 consecutive failures → unhealthy;
1 success → healthy. Admin can also disable a backend manually (`enabled=false`, drain).

### Admin endpoints (`/lb/*`, JSON)
Every write (POST/PUT/PATCH/DELETE) must send `Content-Type: application/json` (body `{}` when empty), else 415. Host must be `localhost` or `127.0.0.1`, else 400. Bodies over 64 KiB get 413.
- `GET /lb/state` →
```json
{
  "strategy": "round_robin",
  "retries": 1,
  "backends": [
    {"id":"A","url":"http://127.0.0.1:8001","healthy":true,"enabled":true,"weight":1,
     "inflight":0,"total":120,"errors":2,"avg_ms":43.1,"p95_ms":90.0,
     "fault":{"mode":"none","latency_ms":0,"error_rate":0.0},
     "last_check_ms": 3.2, "consecutive_failures": 0}
  ],
  "totals": {"requests":360,"errors":4,"retries":3,"rps_1s":12.0,"uptime_s":300.1}
}
```
- `PUT /lb/strategy` body `{"strategy":"least_connections"}`
- `PUT /lb/config` body `{"retries":1}`
- `PATCH /lb/backends/{id}` body any of `{"enabled":bool,"weight":int(1..10)}`
- `POST /lb/backends/{id}/fault` body same as replica `/api/_fault`; LB forwards it to the replica.
- `GET /lb/traces?limit=100` → newest first, ring buffer of 1000:
```json
[{"trace_id":"t_ab12","ts":1733750000.123,"method":"GET","path":"/api/products",
  "client":"127.0.0.1","status":200,"backend":"B","strategy":"round_robin",
  "attempts":[{"backend":"A","status":500,"ms":12.0,"error":"HTTP 500"},{"backend":"B","status":200,"ms":40.2,"error":null}],
  "spans":[{"name":"lb.select","start_ms":0,"dur_ms":0.1},{"name":"upstream A","start_ms":0.1,"dur_ms":12.0},{"name":"upstream B","start_ms":12.2,"dur_ms":40.2}],
  "total_ms":52.6}]
```
- `GET /lb/timeseries` → last 60 seconds, one point per second:
  `[{"t":1733750000,"rps":10,"errors":0,"p95_ms":80.0,"by_backend":{"A":3,"B":4,"C":3}}]`
- `GET /lb/events?limit=50` → newest first: `[{"ts":...,"kind":"health"|"strategy"|"fault"|"config"|"simulation","message":"Backend B marked unhealthy (2 failures)"}]`
- `POST /lb/simulate` body `{"requests":200,"concurrency":20,"path":"/api/work?ms=40","clients":50}` → starts a background load test that sends requests through the LB itself (`http://127.0.0.1:8000`), each with random `X-Client-Id` among `clients`. Returns `{"sim_id":"s_1"}`. Only one simulation at a time (409 otherwise).
- `GET /lb/simulate/{sim_id}` → `{"sim_id":"s_1","status":"running"|"done","sent":120,"ok":118,"failed":2,"by_backend":{"A":40,"B":40,"C":38},"p50_ms":41,"p95_ms":88,"elapsed_s":2.1}`
- `POST /lb/reset` → clears counters, traces, timeseries, events.

### Scenarios (one click lessons)
`POST /lb/scenarios/{name}` applies a preset and returns `{"name":..,"applied":[...messages]}`:
- `baseline`: all faults none, all enabled, weight 1, round_robin.
- `node_down`: fault `down` on B (shows health check removing it and retries).
- `slow_node`: fault `slow` 400 ms on C, strategy least_connections (shows least-conn routing around it).
- `flaky_node`: fault `flaky` error_rate 0.3 on A (shows retries).
- `weighted`: weights A=5 B=3 C=1, strategy weighted.
- `sticky`: strategy ip_hash.

## Frontend routes
- `/` store: promo strip, header with search and category nav, text hero, product grid, product drawer, cart + fake delivery form. The shop shows nothing about replicas or the balancer; it only generates traffic on the `/api` routes. The replica that answered (`X-Instance`) is visible in the admin traces and flow.
- `/admin` panel: overview KPIs, backend nodes, live flow diagram, charts, traces (waterfall), events, scenario + simulation controls, lesson notes.
- `/design` design system page: tokens (color, type, spacing, radius, motion), components gallery.
