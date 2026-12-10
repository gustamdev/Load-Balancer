"""API de administração do balanceador (`/lb/*`) e os cenários de aula.

O painel React lê o estado daqui e muda estratégia, pesos, drain e falhas.
Cada cenário volta tudo ao `baseline` e aplica uma mudança, para que uma
lição não carregue sujeira da anterior.
"""

from typing import Literal

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel, Field

from lb import simulator
from lb.state import NO_FAULT, state
from lb.strategies import STRATEGIES



def require_json(request: Request):
    """Toda escrita no admin exige Content-Type: application/json.
    Um site malicioso consegue mandar um POST "simples" (form, text/plain) para
    localhost sem CORS; com JSON o navegador precisa de preflight, que falha."""
    if request.method in ("POST", "PUT", "PATCH", "DELETE"):
        content_type = request.headers.get("content-type", "").split(";")[0].strip().lower()
        if content_type != "application/json":
            raise HTTPException(415, "send Content-Type: application/json")


router = APIRouter(prefix="/lb", dependencies=[Depends(require_json)])


class StrategyIn(BaseModel):
    strategy: str


class ConfigIn(BaseModel):
    retries: int = Field(ge=0, le=5)


class BackendPatch(BaseModel):
    enabled: bool | None = None
    weight: int | None = Field(None, ge=1, le=10)


class FaultIn(BaseModel):
    mode: Literal["none", "down", "slow", "flaky"] = "none"
    latency_ms: int = Field(0, ge=0, le=10_000)
    error_rate: float = Field(0.0, ge=0.0, le=1.0)


class SimulateIn(BaseModel):
    requests: int = Field(200, ge=1, le=5000)
    concurrency: int = Field(20, ge=1, le=200)
    path: str = Field("/api/work?ms=40", pattern=r"^/api/")
    clients: int = Field(50, ge=1, le=10_000)


def backend_or_404(backend_id):
    backend = state.get(backend_id)
    if backend is None:
        raise HTTPException(404, f"unknown backend {backend_id}")
    return backend


def change_strategy(name):
    state.set_strategy(name)
    state.event("strategy", f"Strategy set to {name}")
    return f"strategy {name}"


async def apply_fault(backend, fault: FaultIn):
    """A falha mora na réplica; o LB só repassa e guarda uma cópia para o painel."""
    try:
        r = await state.client.post(f"{backend.url}/api/_fault", json=fault.model_dump(), timeout=2.0)
        r.raise_for_status()
    except httpx.HTTPError as exc:
        raise HTTPException(502, f"could not reach backend {backend.id}: {type(exc).__name__}")
    backend.fault = r.json()
    state.event("fault", f"Backend {backend.id} fault {fault.mode}")
    return f"{backend.id} fault {fault.mode}"


@router.get("/state")
async def get_state():
    return state.snapshot()


@router.put("/strategy")
async def put_strategy(body: StrategyIn):
    if body.strategy not in STRATEGIES:
        raise HTTPException(422, f"unknown strategy; use one of {sorted(STRATEGIES)}")
    change_strategy(body.strategy)
    return state.snapshot()


@router.put("/config")
async def put_config(body: ConfigIn):
    state.retries = body.retries
    state.event("config", f"Retries set to {body.retries}")
    return state.snapshot()


@router.patch("/backends/{backend_id}")
async def patch_backend(backend_id: str, body: BackendPatch):
    backend = backend_or_404(backend_id)
    if body.enabled is not None:
        backend.enabled = body.enabled
        # Drain: sai da rotação mas continua no ar; requisições em andamento terminam normalmente.
        state.event("config", f"Backend {backend_id} {'enabled' if body.enabled else 'disabled (drain)'}")
    if body.weight is not None:
        backend.weight = body.weight
        state.event("config", f"Backend {backend_id} weight {body.weight}")
    return backend.to_dict()


@router.post("/backends/{backend_id}/fault")
async def post_fault(backend_id: str, body: FaultIn):
    backend = backend_or_404(backend_id)
    await apply_fault(backend, body)
    return backend.fault


@router.get("/traces")
async def get_traces(limit: int = Query(100, ge=1, le=1000)):
    return list(state.traces)[:limit]


@router.get("/timeseries")
async def get_timeseries():
    return state.timeseries()


@router.get("/events")
async def get_events(limit: int = Query(50, ge=1, le=500)):
    return list(state.events)[:limit]


@router.post("/reset")
async def reset():
    state.reset()
    return {"ok": True}


@router.post("/simulate")
async def post_simulate(body: SimulateIn):
    if simulator.running():
        raise HTTPException(409, "a simulation is already running")
    return {"sim_id": simulator.start(**body.model_dump())}


@router.get("/simulate/{sim_id}")
async def get_simulate(sim_id: str):
    sim = simulator.sims.get(sim_id)
    if sim is None:
        raise HTTPException(404, "unknown simulation")
    return simulator.result(sim)


async def baseline():
    applied = []
    for b in state.backends:
        applied.append(await apply_fault(b, FaultIn(**NO_FAULT)))
        b.enabled, b.weight = True, 1
    applied.append("all backends enabled, weight 1")
    applied.append(change_strategy("round_robin"))
    return applied


async def node_down():
    return [await apply_fault(backend_or_404("B"), FaultIn(mode="down"))]


async def slow_node():
    return [await apply_fault(backend_or_404("C"), FaultIn(mode="slow", latency_ms=400)), change_strategy("least_connections")]


async def flaky_node():
    return [await apply_fault(backend_or_404("A"), FaultIn(mode="flaky", error_rate=0.3))]


async def weighted():
    for backend_id, weight in {"A": 5, "B": 3, "C": 1}.items():
        backend_or_404(backend_id).weight = weight
    return ["weights A=5 B=3 C=1", change_strategy("weighted")]


async def sticky():
    return [change_strategy("ip_hash")]


SCENARIOS = {"baseline": None, "node_down": node_down, "slow_node": slow_node,
             "flaky_node": flaky_node, "weighted": weighted, "sticky": sticky}


@router.post("/scenarios/{name}")
async def run_scenario(name: str):
    if name not in SCENARIOS:
        raise HTTPException(404, f"unknown scenario {name}")
    applied = await baseline()
    if SCENARIOS[name]:
        applied += await SCENARIOS[name]()
    state.event("config", f"Scenario {name} applied")
    return {"name": name, "applied": applied}

