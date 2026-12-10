"""Estado e métricas do balanceador.

Tudo fica em memória, num único processo: lista de backends, contadores,
traces (ring buffer de 1000), eventos e uma série temporal por segundo.
Ring buffer = `deque(maxlen=N)`: ao encher, o mais antigo sai sozinho, então a
memória não cresce com o tempo.

p95 = latência abaixo da qual ficam 95% das requisições. Média esconde a cauda
lenta; o p95 mostra o que os usuários mais azarados sentem.
"""

import math
import os
import time
from collections import deque
from dataclasses import dataclass, field

from lb.strategies import STRATEGIES

DEFAULT_BACKENDS = "A=http://127.0.0.1:8001,B=http://127.0.0.1:8002,C=http://127.0.0.1:8003"
NO_FAULT = {"mode": "none", "latency_ms": 0, "error_rate": 0.0}


def percentile(values, q):
    """Percentil pelo método nearest-rank (q entre 0 e 1)."""
    if not values:
        return 0.0
    ordered = sorted(values)
    return round(ordered[max(math.ceil(q * len(ordered)) - 1, 0)], 1)


@dataclass
class Backend:
    id: str
    url: str
    healthy: bool = True  # otimista: começa no pool até o health check provar o contrário
    enabled: bool = True
    weight: int = 1
    inflight: int = 0
    total: int = 0
    errors: int = 0
    latencies: deque = field(default_factory=lambda: deque(maxlen=500))
    fault: dict = field(default_factory=lambda: dict(NO_FAULT))
    last_check_ms: float | None = None
    consecutive_failures: int = 0

    @property
    def available(self):
        return self.healthy and self.enabled

    def to_dict(self):
        lat = list(self.latencies)
        return {
            "id": self.id, "url": self.url, "healthy": self.healthy, "enabled": self.enabled,
            "weight": self.weight, "inflight": self.inflight, "total": self.total, "errors": self.errors,
            "avg_ms": round(sum(lat) / len(lat), 1) if lat else 0.0, "p95_ms": percentile(lat, 0.95),
            "fault": self.fault, "last_check_ms": self.last_check_ms,
            "consecutive_failures": self.consecutive_failures,
        }


def backends_from_env():
    pairs = os.getenv("LB_BACKENDS", DEFAULT_BACKENDS).split(",")
    return [Backend(*p.strip().split("=", 1)) for p in pairs if p.strip()]


class LBState:
    def __init__(self, backends):
        self.backends = backends
        self.retries = 1
        self.client = None  # httpx.AsyncClient compartilhado, criado no lifespan
        self.started = time.time()
        self.set_strategy("round_robin")
        self.reset()

    def set_strategy(self, name):
        self.strategy = name
        self.picker = STRATEGIES[name]()  # estratégia nova começa do zero (contadores, pesos)

    def reset(self):
        self.requests = self.errors = self.retried = 0
        self.traces = deque(maxlen=1000)
        self.events = deque(maxlen=500)
        self.buckets = {}  # segundo (int) -> métricas daquele segundo
        for b in self.backends:
            b.total = b.errors = 0
            b.latencies.clear()

    def get(self, backend_id):
        return next((b for b in self.backends if b.id == backend_id), None)

    def event(self, kind, message):
        self.events.appendleft({"ts": round(time.time(), 3), "kind": kind, "message": message})

    def record(self, trace):
        """Registra uma requisição já respondida pelo proxy."""
        failed = trace["status"] >= 500
        self.requests += 1
        self.errors += failed
        self.retried += max(len(trace["attempts"]) - 1, 0)
        self.traces.appendleft(trace)

        second = int(trace["ts"])
        bucket = self.buckets.setdefault(second, {"rps": 0, "errors": 0, "lat": [], "by_backend": {}})
        bucket["rps"] += 1
        bucket["errors"] += failed
        bucket["lat"].append(trace["total_ms"])
        if trace["backend"]:
            bucket["by_backend"][trace["backend"]] = bucket["by_backend"].get(trace["backend"], 0) + 1
        for old in [s for s in self.buckets if s < second - 120]:  # guarda só ~2 min
            del self.buckets[old]

    def timeseries(self):
        """Últimos 60 segundos, um ponto por segundo (segundo sem tráfego = zeros)."""
        now = int(time.time())
        points = []
        for t in range(now - 59, now + 1):
            b = self.buckets.get(t)
            points.append({
                "t": t,
                "rps": b["rps"] if b else 0,
                "errors": b["errors"] if b else 0,
                "p95_ms": percentile(b["lat"], 0.95) if b else 0.0,
                "by_backend": dict(b["by_backend"]) if b else {},
            })
        return points

    def snapshot(self):
        last_second = self.buckets.get(int(time.time()) - 1)
        return {
            "strategy": self.strategy,
            "retries": self.retries,
            "backends": [b.to_dict() for b in self.backends],
            "totals": {
                "requests": self.requests, "errors": self.errors, "retries": self.retried,
                "rps_1s": float(last_second["rps"]) if last_second else 0.0,
                "uptime_s": round(time.time() - self.started, 1),
            },
        }


state = LBState(backends_from_env())
