"""Estratégias de balanceamento: "para qual réplica mando esta requisição?".

Cada estratégia tem um método `pick(candidates, client_key)`. `candidates` já
vem filtrado pelo LB (só réplicas saudáveis, habilitadas e ainda não tentadas
nesta requisição). `client_key` é o IP do cliente ou o header `X-Client-Id`.
São puras: não fazem rede, por isso dá para testar com objetos simples.
"""

import hashlib
import random


class RoundRobin:
    """Uma de cada vez, em ordem: A, B, C, A, B, C...
    Justo quando as réplicas são iguais e as requisições custam o mesmo."""

    def __init__(self):
        self.next = 0

    def pick(self, candidates, client_key):
        chosen = candidates[self.next % len(candidates)]
        self.next += 1
        return chosen


class LeastConnections:
    """Manda para quem tem menos requisições em andamento agora.
    Uma réplica lenta segura conexões por mais tempo, então recebe menos tráfego."""

    def __init__(self):
        self.next = 0

    def pick(self, candidates, client_key):
        lowest = min(b.inflight for b in candidates)
        tied = [b for b in candidates if b.inflight == lowest]
        # Empate (comum com pouca carga): roda entre os empatados, senão A levaria tudo.
        chosen = tied[self.next % len(tied)]
        self.next += 1
        return chosen


class Weighted:
    """Smooth weighted round robin (o algoritmo do nginx).
    Pesos 5:3:1 dão 5, 3 e 1 escolhas a cada 9, intercaladas (A A B A C A B A B)
    em vez de rajadas (A A A A A B B B C)."""

    def __init__(self):
        self.current = {}

    def pick(self, candidates, client_key):
        total = 0
        for b in candidates:
            self.current[b.id] = self.current.get(b.id, 0) + b.weight
            total += b.weight
        chosen = max(candidates, key=lambda b: self.current[b.id])
        self.current[chosen.id] -= total
        return chosen


class IpHash:
    """O mesmo cliente cai sempre na mesma réplica (sessão "grudenta").
    Usamos rendezvous hashing: cada réplica ganha uma nota hash(cliente, réplica)
    e vence a maior. Se uma réplica cai, só os clientes dela mudam de lugar;
    com `hash % N` quase todos mudariam."""

    def pick(self, candidates, client_key):
        return max(candidates, key=lambda b: self.score(client_key, b.id))

    @staticmethod
    def score(client_key, backend_id):
        # Hash criptográfico espalha bem. CRC32 é linear: chaves parecidas
        # ("client-1", "client-2") davam notas correlacionadas e uma réplica ficava sem ninguém.
        digest = hashlib.blake2b(f"{client_key}|{backend_id}".encode(), digest_size=8).digest()
        return int.from_bytes(digest, "big")


class Random:
    """Sorteio. Simples e, com muitas requisições, fica perto do round robin."""

    def pick(self, candidates, client_key):
        return random.choice(candidates)


STRATEGIES = {
    "round_robin": RoundRobin,
    "least_connections": LeastConnections,
    "weighted": Weighted,
    "ip_hash": IpHash,
    "random": Random,
}
