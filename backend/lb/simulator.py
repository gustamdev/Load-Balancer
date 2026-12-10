"""Gerador de carga embutido: um "teste de carga" que passa pelo próprio LB.

Dispara N requisições com no máximo `concurrency` ao mesmo tempo (semáforo).
Cada uma leva um `X-Client-Id` sorteado entre `clients` clientes falsos, para
que ip_hash tenha muitos "usuários" diferentes para espalhar.
"""

import asyncio
import os
import random
import time

import httpx

from lb.state import percentile, state

LB_SELF_URL = os.getenv("LB_SELF_URL", "http://127.0.0.1:8000")

sims = {}  # sim_id -> dados da simulação (ficam todas; são poucas e pequenas)
_tasks = set()  # referência forte: o asyncio só guarda referência fraca de tasks


def running():
    return any(s["status"] == "running" for s in sims.values())


def result(sim):
    return {
        "sim_id": sim["sim_id"], "status": sim["status"], "sent": sim["sent"], "ok": sim["ok"],
        "failed": sim["failed"], "by_backend": sim["by_backend"],
        "p50_ms": percentile(sim["lat"], 0.50), "p95_ms": percentile(sim["lat"], 0.95),
        "elapsed_s": round((sim["ended"] or time.perf_counter()) - sim["started"], 2),
    }


def start(requests, concurrency, path, clients):
    sim_id = f"s_{len(sims) + 1}"
    sims[sim_id] = {"sim_id": sim_id, "status": "running", "sent": 0, "ok": 0, "failed": 0,
                    "by_backend": {}, "lat": [], "started": time.perf_counter(), "ended": None}
    task = asyncio.create_task(run(sims[sim_id], requests, concurrency, path, clients))
    _tasks.add(task)
    task.add_done_callback(_tasks.discard)
    state.event("simulation", f"Simulation {sim_id} started: {requests} requests, concurrency {concurrency}, {path}")
    return sim_id


async def run(sim, requests, concurrency, path, clients):
    gate = asyncio.Semaphore(concurrency)

    async def one(client):
        async with gate:
            sim["sent"] += 1
            t0 = time.perf_counter()
            try:
                r = await client.get(path, headers={"X-Client-Id": f"client-{random.randrange(clients)}"})
                ok = r.status_code < 500
                instance = r.headers.get("x-instance")
            except httpx.HTTPError:
                ok, instance = False, None
            sim["lat"].append((time.perf_counter() - t0) * 1000)
            sim["ok" if ok else "failed"] += 1
            if ok and instance:
                sim["by_backend"][instance] = sim["by_backend"].get(instance, 0) + 1

    try:
        async with httpx.AsyncClient(base_url=LB_SELF_URL, timeout=10.0,
                                     limits=httpx.Limits(max_connections=concurrency)) as client:
            await asyncio.gather(*(one(client) for _ in range(requests)))
    finally:
        sim["status"], sim["ended"] = "done", time.perf_counter()
        state.event("simulation", f"Simulation {sim['sim_id']} done: {sim['ok']} ok, {sim['failed']} failed")
