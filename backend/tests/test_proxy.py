import asyncio

import httpx
import pytest

from lb.main import app
from lb.state import Backend, state


def replica(request):
    if request.url.host == "a":
        return httpx.Response(500, json={"detail": "boom"}, headers={"X-Instance": "A"})
    return httpx.Response(200, json={"instance": "B", "items": []}, headers={"X-Instance": "B"})


@pytest.fixture
def lb():
    """Troca o estado global por réplicas falsas (MockTransport) e restaura no fim."""
    saved = (state.backends, state.client, state.strategy, state.retries)
    state.client = httpx.AsyncClient(transport=httpx.MockTransport(replica))
    state.set_strategy("round_robin")
    state.retries = 1

    def call(method, path, backends, **kwargs):
        async def go():
            state.backends = backends
            state.reset()
            async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://127.0.0.1") as c:
                return await c.request(method, path, **kwargs)
        return asyncio.run(go())

    yield call
    state.backends, state.client, _, state.retries = saved
    state.set_strategy(saved[2])
    state.reset()


def two():
    return [Backend("A", "http://a"), Backend("B", "http://b")]


def test_retry_on_5xx_goes_to_other_backend(lb):
    r = lb("GET", "/api/products", two())
    assert r.status_code == 200
    assert r.headers["x-instance"] == "B"
    assert r.headers["x-lb-attempts"] == "2"
    assert [a["backend"] for a in state.traces[0]["attempts"]] == ["A", "B"]
    assert state.snapshot()["totals"]["retries"] == 1


def test_post_is_not_retried(lb):
    # Checkout não é idempotente: repetir poderia criar 2 pedidos.
    r = lb("POST", "/api/cart/checkout", two(), json={"items": [{"id": "runner-01", "qty": 1}]})
    assert r.status_code == 500
    assert r.headers["x-lb-attempts"] == "1"
    assert [a["backend"] for a in state.traces[0]["attempts"]] == ["A"]


def test_no_healthy_backend_returns_503(lb):
    r = lb("GET", "/api/products", [Backend("A", "http://a", healthy=False)])
    assert r.status_code == 503
    assert r.json() == {"detail": "no healthy backend"}


def test_admin_write_requires_json(lb):
    assert lb("POST", "/lb/reset", two()).status_code == 415
    assert lb("POST", "/lb/reset", two(), json={}).status_code == 200


def test_body_too_large_is_rejected(lb):
    assert lb("POST", "/api/cart/checkout", two(), content=b"x" * (64 * 1024 + 1)).status_code == 413


def test_unknown_host_is_rejected(lb):
    assert lb("GET", "/lb/state", two(), headers={"Host": "evil.example"}).status_code == 400
