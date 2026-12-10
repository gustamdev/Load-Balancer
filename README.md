<p align="center">
  <img src="docs/assets/logo.svg" alt="LB LAB" width="96" height="96">
</p>

<h1 align="center">LB LAB</h1>

<p align="center">
  <strong>Laboratório de balanceamento de carga: três réplicas FastAPI atrás de um balanceador escrito em Python, com um painel de administração ao vivo.</strong><br>
  Uma loja fictícia de tênis e roupas esportivas, sem marca, existe só para gerar tráfego: você derruba uma réplica, deixa outra lenta e vê o balanceador reagir.
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-141414?labelColor=333333" alt="Licença MIT"></a>
  <img src="https://img.shields.io/badge/python-3.11%2B-141414?labelColor=333333" alt="Python 3.11 ou superior">
  <img src="https://img.shields.io/badge/node-24-141414?labelColor=333333" alt="Node.js 24">
  <img src="https://img.shields.io/badge/FastAPI-141414?labelColor=333333" alt="FastAPI">
  <img src="https://img.shields.io/badge/React-141414?labelColor=333333" alt="React">
  <img src="https://img.shields.io/badge/TypeScript-141414?labelColor=333333" alt="TypeScript">
  <img src="https://img.shields.io/badge/Vite-141414?labelColor=333333" alt="Vite">
</p>

<p align="center">
  <a href="#o-que-o-projeto-mostra">Funcionalidades</a> ·
  <a href="#arquitetura">Arquitetura</a> ·
  <a href="#como-rodar">Como rodar</a> ·
  <a href="#api">API</a> ·
  <a href="#segurança">Segurança</a> ·
  <a href="#estrutura">Estrutura</a> ·
  <a href="#licenças">Licenças</a>
</p>

---

O foco do projeto é a **arquitetura**: um balanceador de carga (reverse proxy) escrito do zero, as cinco estratégias de distribuição, o health check, o retry seguro e o painel de administração que mostra tudo isso em tempo real. A loja é só um suporte: ela gera as requisições que o balanceador distribui. Quatro peças:

| Peça | Pasta | Papel |
|---|---|---|
| **Balanceador** | `backend/lb/` | Reverse proxy na porta 8000. Escolhe a réplica pela estratégia ativa, repassa a requisição, repete em outra réplica quando é seguro, faz health check e grava um trace por requisição. Também serve a API de administração `/lb/*`. |
| **Réplicas** | `backend/app/` | A mesma aplicação FastAPI rodando três vezes (A, B e C, portas 8001 a 8003). Cada resposta leva o cabeçalho `X-Instance`. Aceitam falhas injetadas: `down`, `slow` e `flaky`. |
| **Painel de administração** | `frontend/`, rota `/admin` | Estado das réplicas, estratégia, fluxo ao vivo, gráficos, traces, cenários prontos e teste de carga. |
| **Loja** (suporte) | `frontend/`, rota `/` | Catálogo de seis produtos, sacola e checkout. Só gera tráfego: a réplica que atendeu aparece nos traces e no fluxo do painel. A rota `/design` traz o sistema visual (tokens e componentes). |

**Stack:** Python · FastAPI · Uvicorn · httpx · Pydantic · pytest · uv · React · TypeScript · Vite · React Router · Recharts

> [!NOTE]
> Projeto de estudo. **Não há autenticação, de propósito:** o foco é a arquitetura, o balanceador e o painel de administração. Por isso o balanceador e as réplicas escutam só em `127.0.0.1` e só aceitam `Host` `localhost` ou `127.0.0.1`. Não exponha as portas na rede. A loja é fictícia: o checkout não grava nada, não cobra nada e não baixa estoque.

> [!TIP]
> **Veja o retry funcionar.** Abra `/admin`, aplique o cenário **Réplica fora** e faça compras ou rode um teste de carga. Nos traces, as requisições que caíram na réplica B antes do health check mostram duas tentativas: a primeira falha, a segunda responde. Depois do segundo health check com falha (cerca de 4 s), B sai da rotação.

<p align="center">
  <img src="docs/screenshots/admin-overview.png" alt="Painel de administração, seção Visão geral: indicadores de requisições por segundo, total, taxa de erro, retries, p95 e réplicas ativas" width="900">
</p>

## Sumário

- [O que o projeto mostra](#o-que-o-projeto-mostra)
- [Arquitetura](#arquitetura)
- [Termos técnicos do sistema](#termos-técnicos-do-sistema)
- [Como rodar](#como-rodar)
- [API](#api)
- [Testes e qualidade](#testes-e-qualidade)
- [Decisões e limites](#decisões-e-limites)
- [Segurança](#segurança)
- [Estrutura](#estrutura)
- [Licenças](#licenças)

## O que o projeto mostra

### Balanceador de carga (Python)

- **Cinco estratégias** (`backend/lb/strategies.py`), cada uma uma classe pura com `pick(candidates, client_key)`, testável sem rede:

| Estratégia | Ideia | Quando falha |
|---|---|---|
| `round_robin` | A, B, C, A, B, C... | Réplicas de velocidades diferentes recebem a mesma carga. |
| `least_connections` | Vence quem tem menos requisições em andamento; empate gira entre as empatadas. Uma réplica lenta segura conexões e recebe menos tráfego. | Com carga muito baixa tudo empata e age como round robin. |
| `weighted` | Smooth weighted round robin (o algoritmo do nginx). Pesos 5:3:1 dão 50, 30 e 10 escolhas a cada 90, intercaladas. | Os pesos são fixos: não reagem a uma réplica que ficou lenta. |
| `ip_hash` | O mesmo cliente cai sempre na mesma réplica (sessão fixa), por rendezvous hashing com `blake2b`. Se uma réplica cai, só os clientes dela mudam. | Poucos clientes pesados podem sobrecarregar uma réplica. |
| `random` | Sorteio. Com volume, fica perto do round robin. | Rajadas curtas ficam desiguais. |

- **Health check ativo:** a cada 2 s o balanceador chama `GET /api/health` em cada réplica (timeout de 1 s). Duas falhas seguidas tiram a réplica do pool; um sucesso a devolve. Um cliente HTTP próprio evita que o check espere na fila do tráfego e marque uma réplica saudável como fora.
- **Retry só de requisição idempotente:** erro de conexão, timeout (3 s) ou 5xx leva a nova tentativa em **outra** réplica, até `retries` vezes (padrão 1, de 0 a 5). `POST` e `PATCH` não são repetidos: o servidor pode ter gravado antes de falhar, e repetir criaria dois pedidos.
- **Drain:** `PATCH /lb/backends/{id}` com `{"enabled": false}` tira a réplica da rotação sem derrubá-la; o que já está em andamento termina.
- **Trace por requisição:** cada tentativa vira um span (`lb.select`, `upstream A`...), e a resposta leva os cabeçalhos `X-Instance`, `X-Trace-Id`, `X-LB-Strategy` e `X-LB-Attempts`.
- **Métricas em memória:** contadores por réplica, p95, série temporal de 60 s e eventos, em buffers circulares que não crescem com o tempo.
- **Falhas injetadas nas réplicas:** `down` (503 em tudo, exceto no controle de falhas), `slow` (soma `latency_ms` a cada requisição) e `flaky` (500 com probabilidade `error_rate`).
- **Gerador de carga embutido:** de 1 a 5000 requisições, concorrência de 1 a 200, até 10 000 clientes falsos via `X-Client-Id`. Uma simulação por vez.

### Cenários prontos

`POST /lb/scenarios/{nome}` volta tudo ao `baseline` e aplica uma mudança, para que uma lição não carregue sujeira da anterior.

| Cenário | Mudança | O que observar |
|---|---|---|
| `baseline` | nenhuma | rotação uniforme |
| `node_down` | B em `down` | retries sobem; B sai do pool em cerca de 4 s |
| `slow_node` | C em `slow` (400 ms) e `least_connections` | C recebe menos tráfego |
| `flaky_node` | A em `flaky` (30%) | os retries escondem os 500; o checkout (POST) não é repetido |
| `weighted` | pesos A=5, B=3, C=1 e `weighted` | divisão 5:3:1 |
| `sticky` | `ip_hash` | cada `X-Client-Id` fica numa réplica só |

### Painel de administração

Atualiza uma vez por segundo (dá para pausar). Seções: Visão geral, Réplicas (peso, habilitar e falhas), Estratégia, Fluxo ao vivo, Gráficos, Traces (com cascata de spans), Usuários, Eventos, Cenários e Teste de carga. O botão de zerar contadores pede confirmação.

<p align="center">
  <img src="docs/screenshots/shop.png" alt="Loja fictícia de tênis e roupas esportivas, em preto e branco, com a grade de produtos" width="49%">
  <img src="docs/screenshots/admin-replicas.png" alt="Painel de administração, seção Réplicas: estado, peso, requisições em curso e botões de falha de cada réplica" width="49%">
</p>

### Loja (suporte ao balanceador)

Seis produtos fixos (quatro tênis e duas peças de roupa), sacola e checkout. A loja só gera tráfego; qual réplica respondeu (cabeçalho `X-Instance`) aparece nos traces e no fluxo do painel. Sem a loja, o teste de carga do painel gera o mesmo efeito.

## Arquitetura

```
 navegador ──► Vite :5173 ──/api e /lb──► Balanceador :8000 ──► réplica A :8001
 (loja e painel)                              │      ├────────► réplica B :8002
                                              │      └────────► réplica C :8003
                                              └── health check a cada 2 s (GET /api/health)
```

### Caminho de uma requisição `/api/*`

```
requisição ─► candidatas = saudáveis + habilitadas + ainda não tentadas
                   │
                   ├─ nenhuma ─────────────────────────────► 503 "no healthy backend"
                   ▼
            estratégia.pick() ─► encaminha (timeout 3 s)
                   │
                   ├─ resposta < 500 ─────────────────────► devolve
                   ├─ erro/5xx em POST ou PATCH ──────────► devolve a falha (sem retry)
                   └─ erro/5xx em GET, PUT ou DELETE ─────► volta ao filtro e tenta OUTRA réplica
                                                            (até `retries`; sem conexão na última: 502)
```

- **Estado em memória**, num único processo: réplicas, contadores, traces (1000), eventos (500) e série temporal (guarda cerca de 2 min, serve os últimos 60 s).
- **Proxy do Vite:** em desenvolvimento o navegador só fala com a própria origem (`:5173`); o Vite repassa `/api` e `/lb` ao balanceador. Por isso não há CORS.
- **Réplicas idênticas:** a escala é horizontal. Em vez de uma máquina maior, várias iguais atrás de um balanceador.

## Termos técnicos do sistema

| Termo | Onde e como aparece |
|---|---|
| **Reverse proxy** | `lb/main.py`: a rota `/api/{path}` filtra candidatas, escolhe, repassa com `httpx` e devolve a resposta com cabeçalhos de diagnóstico |
| **Escala horizontal** | `app/main.py` roda três vezes, distinguido por `INSTANCE_ID`; o cabeçalho `X-Instance` diz quem atendeu |
| **Estratégia de balanceamento** | `lb/strategies.py`: dicionário `STRATEGIES` com `round_robin`, `least_connections`, `weighted`, `ip_hash` e `random`; trocar a estratégia cria uma instância nova, sem contadores antigos |
| **Smooth weighted round robin** | `Weighted`: cada escolha soma o peso ao saldo de cada réplica, escolhe o maior saldo e desconta o total; intercala em vez de rajadas |
| **Rendezvous hashing** | `IpHash`: cada réplica ganha uma nota `hash(cliente, réplica)` e vence a maior; `blake2b`, porque CRC32 é linear e deixava uma réplica sem clientes |
| **Health check ativo** | `health_loop` e `check` em `lb/main.py`: 2 s de intervalo, 1 s de timeout, 2 falhas para sair, 1 sucesso para voltar |
| **Retry idempotente** | conjunto `IDEMPOTENT` em `lb/main.py`: `GET`, `HEAD`, `PUT`, `DELETE`, `OPTIONS`; o proxy aceita `GET`, `POST`, `PUT`, `PATCH` e `DELETE` |
| **Drain** | `PATCH /lb/backends/{id}` com `enabled=false`: a réplica sai da rotação e continua no ar |
| **Injeção de falhas** | `POST /api/_fault` na réplica (`app/main.py`); o balanceador repassa e guarda uma cópia para o painel |
| **Trace e span** | `LBState.record` em `lb/state.py`: um trace por requisição, um span por seleção e por tentativa |
| **Buffer circular** | `deque(maxlen=N)`: traces (1000), eventos (500) e latências por réplica (500); ao encher, o mais antigo sai |
| **p95** | `percentile` em `lb/state.py`, método nearest-rank: a latência abaixo da qual ficam 95% das requisições |
| **Série temporal** | `LBState.buckets`: um balde por segundo; `timeseries()` devolve os últimos 60 |
| **Gerador de carga** | `lb/simulator.py`: semáforo limita a concorrência; cada requisição leva um `X-Client-Id` sorteado |
| **Middleware ASGI puro** | `BodyLimit` e `FaultAndInstanceHeader`: evitam a task extra por requisição do `BaseHTTPMiddleware` do Starlette |
| **Pool de conexões** | `httpx.AsyncClient` com até 256 conexões e só 20 em keep-alive; o health check usa um cliente separado |
| **Allowlist de `Host`** | `TrustedHostMiddleware` com `ALLOWED_HOSTS`: bloqueia DNS rebinding |
| **JSON obrigatório na escrita** | `require_json` em `lb/admin.py`: sem `Content-Type: application/json` o `/lb/*` responde 415, o que força um preflight de CORS que falha em páginas de terceiros |

## Como rodar

Requisitos: Python 3.11 ou superior, [uv](https://docs.astral.sh/uv/), Node.js com npm e bash (macOS ou Linux). O Vite 8 pede Node 20.19 ou superior (ou 22.12 e acima); o projeto foi testado com o Node 24.

```bash
cd lb-lab
./start.sh
```

O script roda `uv sync --locked` no backend, sobe as três réplicas, o balanceador e o servidor de desenvolvimento do frontend (`npm install` só se faltar `node_modules`). `Ctrl+C` derruba tudo.

| Processo | Porta | Endereço |
|---|---|---|
| Réplica A, B e C | 8001, 8002 e 8003 | `http://127.0.0.1:800{1,2,3}` (só o balanceador as chama) |
| Balanceador | 8000 | `http://127.0.0.1:8000/lb/state` |
| Frontend (Vite) | 5173 | loja em `http://localhost:5173`, painel em `/admin`, sistema visual em `/design` |

### Só o backend

```bash
cd backend
uv sync --locked
INSTANCE_ID=A uv run uvicorn app.main:app --port 8001 &
INSTANCE_ID=B uv run uvicorn app.main:app --port 8002 &
INSTANCE_ID=C uv run uvicorn app.main:app --port 8003 &
uv run uvicorn lb.main:app --port 8000
```

### Variáveis de ambiente

| Variável | Padrão | Quem usa |
|---|---|---|
| `INSTANCE_ID` | `A` | réplica |
| `LB_BACKENDS` | `A=http://127.0.0.1:8001,B=http://127.0.0.1:8002,C=http://127.0.0.1:8003` | balanceador |
| `LB_SELF_URL` | `http://127.0.0.1:8000` | gerador de carga (manda a carga pelo próprio balanceador) |
| `ALLOWED_HOSTS` | `127.0.0.1,localhost` | balanceador e réplicas |

Exemplos de `curl` para cada rota estão em [docs/backend/README.md](docs/backend/README.md).

## API

Contrato completo (formatos de resposta, cenários, regras de retry) em [docs/api/contract.md](docs/api/contract.md). Todas as rotas abaixo são locais e sem autenticação.

| Área | Rotas | Acesso |
|---|---|---|
| Proxy | `/api/*` com `GET`, `POST`, `PUT`, `PATCH`, `DELETE`, na porta 8000 | local |
| Loja (via proxy, atendida por uma réplica) | `GET /api/products`, `GET /api/products/{id}`, `POST /api/cart/checkout`, `GET /api/work?ms=` | local |
| Réplica | `GET /api/health`, `POST /api/_fault` (portas 8001 a 8003) | local |
| Estado e métricas | `GET /lb/state`, `GET /lb/traces?limit=`, `GET /lb/timeseries`, `GET /lb/events?limit=` | local |
| Configuração | `PUT /lb/strategy`, `PUT /lb/config`, `PATCH /lb/backends/{id}`, `POST /lb/backends/{id}/fault` | local, JSON |
| Cenários | `POST /lb/scenarios/{nome}`: `baseline`, `node_down`, `slow_node`, `flaky_node`, `weighted`, `sticky` | local, JSON |
| Carga e reset | `POST /lb/simulate`, `GET /lb/simulate/{id}`, `POST /lb/reset` | local, JSON |

Toda escrita em `/lb/*` exige `Content-Type: application/json` (corpo `{}` quando não há dados), senão 415. Corpo acima de 64 KiB dá 413; corpo sem `Content-Length` (chunked) dá 411; `Host` fora da lista dá 400.

## Testes e qualidade

```bash
cd backend  && uv run pytest -q     # 13 testes, sem rede
cd frontend && npm run check        # autoverificação de lib/stats.ts e lib/color.ts, em Node, sem framework
cd frontend && npm run build        # tsc --noEmit + vite build
```

Os testes do backend não abrem porta nem chamam rede: as réplicas são falsas (`httpx.MockTransport`) e o app é chamado por `httpx.ASGITransport`. Cobrem as estratégias (ordem do round robin, 50/30/10 do weighted, ip_hash fixo e bem espalhado, menor `inflight`, réplica fora do filtro), o proxy (retry em 5xx, `POST` sem retry, 503 sem réplica saudável, 415 sem JSON, 413 e 400 de `Host`) e a réplica (cabeçalho `X-Instance`, falha `down`, limite de corpo).

Sem cobertura automática: o loop de health check, o gerador de carga, os cenários e o frontend. Não há linter nem CI configurados.

## Decisões e limites

- **Estado em memória, um processo:** reiniciar o balanceador zera tudo, e só um worker é possível. Um balanceador real com várias instâncias precisaria de estado compartilhado.
- **Retry só de idempotente:** um timeout não prova que a réplica não fez nada. Sistemas reais tornam o `POST` repetível com `Idempotency-Key` deduplicada no servidor; este laboratório não faz isso.
- **Janela de detecção:** entre a réplica morrer e a segunda falha do health check, requisições reais ainda chegam nela; o retry esconde essas falhas. O cenário `node_down` mostra exatamente isso.
- **Desempenho:** o balanceador é um processo Python que é servidor e cliente HTTP ao mesmo tempo, então sob carga o limite é CPU. O gerador de carga roda dentro dele e disputa a mesma CPU.
- **Sem persistência:** os seis produtos ficam no código da réplica; o checkout só simula 80 ms de trabalho e devolve um número de pedido.
- **Dependências com idade mínima:** `exclude-newer` no `pyproject.toml` ignora versões publicadas na última semana antes da data do lock; `min-release-age=7` no `.npmrc` faz o mesmo no npm. Versões do frontend ficam fixas, sem `^`.

## Segurança

- Sem CORS: o navegador nunca sai da própria origem.
- Escrita em `/lb/*` só com `Content-Type: application/json`, para que um POST "simples" de outra página (formulário, `text/plain`) não passe sem preflight.
- Allowlist de `Host` (`ALLOWED_HOSTS`) no balanceador e nas réplicas: bloqueia DNS rebinding.
- Corpo limitado a 64 KiB, `Content-Length` obrigatório, checkout com no máximo 50 itens, entradas validadas com Pydantic (limites em `retries`, `weight`, `latency_ms`, `error_rate`, `requests`, `concurrency`, `clients`; `path` do teste de carga precisa começar por `/api/`).
- O balanceador descarta `X-Forwarded-For`, `X-Trace-Id`, cabeçalhos de um salto só e os listados em `Connection`, e escreve os próprios valores.
- O backend escuta só em `127.0.0.1`. `uv sync --locked` instala exatamente o `uv.lock`.

### Limites conhecidos

- **Sem autenticação**, por decisão do projeto: use só em localhost.
- `X-Client-Id` é aceito como veio, então qualquer cliente escolhe a própria réplica fixa.
- O balanceador repassa tudo em `/api/*`, inclusive `POST /api/_fault`: quem alcança a porta 8000 consegue injetar falha em uma réplica sem passar pela API `/lb/*`.
- As réplicas, na porta 8001 a 8003, também aceitam `POST /api/_fault` direto, sem nenhuma checagem além de `Host`.
- Os servidores são de desenvolvimento (Uvicorn e Vite), sem TLS.

## Estrutura

```
backend/
  app/main.py          réplica: API da loja, cabeçalho X-Instance, falhas injetadas
  lb/
    main.py            balanceador: proxy, retry, health check, traces
    strategies.py      as cinco estratégias (classes puras com pick)
    state.py           estado em memória: réplicas, contadores, buffers, p95, série temporal
    admin.py           API /lb/* e cenários prontos
    simulator.py       gerador de carga embutido
  tests/               pytest: estratégias, proxy e réplica
  pyproject.toml       dependências (fastapi, uvicorn, httpx) e configuração do pytest
  uv.lock              versões exatas
frontend/
  src/
    main.tsx           rotas: /, /admin e /design
    pages/             Store, Admin e Design
    components/        componentes compartilhados e os do painel
    lib/               cliente da API, polling, estatísticas, tipos
    styles/            tokens e CSS de cada página
  index.html
  vite.config.ts       porta 5173 e proxy de /api e /lb para o balanceador
  package.json         scripts dev, build, preview e check
docs/
  api/                 contrato da API
  backend/             guia do backend, estratégias, cenários, exemplos curl
  frontend/            guia do frontend
  design/              especificação visual
  assets/              logo
  screenshots/         capturas de tela deste README
start.sh               sobe réplicas, balanceador e frontend; Ctrl+C derruba tudo
LICENSE                MIT
```

## Licenças

Código: [MIT](LICENSE). As dependências mantêm as próprias licenças (veja `backend/uv.lock` e `frontend/package-lock.json`). A loja, os produtos e os pedidos são fictícios.
