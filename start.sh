#!/usr/bin/env bash
# Sobe as 3 réplicas (8001-8003), o balanceador (8000) e o frontend (5173).
# Ctrl+C derruba tudo.
set -eo pipefail
ROOT="$(cd "$(dirname "$0")" && pwd)"
pids=()

cleanup() {
  trap - EXIT INT TERM
  [ ${#pids[@]} -gt 0 ] && kill "${pids[@]}" 2>/dev/null
  wait 2>/dev/null || true
}
trap cleanup EXIT INT TERM

cd "$ROOT/backend"
uv sync --locked
# Chama o uvicorn do venv direto: o PID guardado é o do servidor, não de um wrapper.
for spec in A:8001 B:8002 C:8003; do
  id=${spec%%:*}; port=${spec##*:}
  INSTANCE_ID=$id PORT=$port .venv/bin/uvicorn app.main:app --host 127.0.0.1 --port "$port" &
  pids+=($!)
done
.venv/bin/uvicorn lb.main:app --host 127.0.0.1 --port 8000 &
pids+=($!)

cd "$ROOT/frontend"
[ -d node_modules ] || npm install
npm run dev &
pids+=($!)

echo "Loja: http://localhost:5173  Admin: http://localhost:5173/admin  LB: http://127.0.0.1:8000/lb/state"
wait
