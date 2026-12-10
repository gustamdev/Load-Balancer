from collections import Counter

from lb.state import Backend
from lb.strategies import IpHash, LeastConnections, RoundRobin, Weighted


def three():
    return [Backend("A", "http://a"), Backend("B", "http://b"), Backend("C", "http://c")]


def test_round_robin_order():
    rr, pool = RoundRobin(), three()
    assert [rr.pick(pool, "x").id for _ in range(6)] == ["A", "B", "C", "A", "B", "C"]


def test_smooth_weighted_5_3_1():
    pool = three()
    for b, w in zip(pool, (5, 3, 1)):
        b.weight = w
    w = Weighted()
    picks = [w.pick(pool, "x").id for _ in range(90)]
    assert Counter(picks) == {"A": 50, "B": 30, "C": 10}
    assert "AAA" not in "".join(picks[:9])  # suave: intercala em vez de rajada


def test_ip_hash_is_sticky():
    h, pool = IpHash(), three()
    for client in ("10.0.0.1", "client-7", "client-42"):
        assert len({h.pick(pool, client).id for _ in range(20)}) == 1


def test_ip_hash_spreads_similar_client_ids():
    # Os IDs do simulador são parecidos (client-0..49); todos os 3 devem receber uma fatia justa.
    h, pool = IpHash(), three()
    counts = Counter(h.pick(pool, f"client-{i}").id for i in range(50))
    assert set(counts) == {"A", "B", "C"} and min(counts.values()) >= 8, counts


def test_least_connections_picks_min():
    pool = three()
    pool[0].inflight, pool[1].inflight, pool[2].inflight = 5, 1, 3
    assert LeastConnections().pick(pool, "x").id == "B"


def test_unhealthy_skipped_by_lb_filter():
    # O LB filtra `available` antes de chamar a estratégia (lb/main.py).
    pool = three()
    pool[1].healthy = False
    pool[2].enabled = False
    rr = RoundRobin()
    candidates = [b for b in pool if b.available]
    assert {rr.pick(candidates, "x").id for _ in range(5)} == {"A"}
