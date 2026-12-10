import asyncio

import httpx

import app.main as replica


def call(*requests):
    async def go():
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=replica.app), base_url="http://127.0.0.1") as c:
            return [await c.request(m, p, **kw) for m, p, kw in requests]
    return asyncio.run(go())


def test_instance_header_fault_down_and_body_limit():
    try:
        ok, down, health, fault_ctl, big = call(
            ("GET", "/api/products", {}),
            ("POST", "/api/_fault", {"json": {"mode": "down"}}),
            ("GET", "/api/health", {}),
            ("POST", "/api/_fault", {"json": {"mode": "none"}}),
            ("POST", "/api/cart/checkout", {"content": b"x" * (64 * 1024 + 1)}),
        )
    finally:
        replica.fault = replica.Fault()
    assert ok.status_code == 200 and ok.headers["x-instance"] == replica.INSTANCE_ID
    assert down.status_code == 200  # o controle de falhas nunca falha
    assert health.status_code == 503 and health.headers["x-instance"] == replica.INSTANCE_ID
    assert fault_ctl.json()["mode"] == "none"
    assert big.status_code == 413
