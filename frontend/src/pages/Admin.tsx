import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../lib/api'
import { usePoll } from '../lib/usePoll'
import type { LbEvent, LbState, Point, Strategy, Trace } from '../lib/types'
import { Badge, Button, EmptyState, ErrorState, Stat, Toggle, Wordmark } from '../components/ui'
import { Nodes } from '../components/admin/Nodes'
import { Flow } from '../components/admin/Flow'
import { Charts } from '../components/admin/Charts'
import { Traces, Users } from '../components/admin/Traces'
import { LoadTest } from '../components/admin/LoadTest'
import '../styles/admin.css'

// Dark by default; the saved choice wins.
function useDarkTheme() {
  const [dark, setDark] = useState(() => localStorage.getItem('lb-admin-theme') !== 'light')
  useEffect(() => { localStorage.setItem('lb-admin-theme', dark ? 'dark' : 'light') }, [dark])
  return [dark, setDark] as const
}

const STRATEGIES: { id: Strategy; name: string; text: string }[] = [
  { id: 'round_robin', name: 'Round robin', text: 'Entrega uma requisição para cada réplica, em fila: A, B, C, A, B, C. É simples e justo quando as réplicas são iguais, mas ignora se uma delas está lenta ou ocupada.' },
  { id: 'least_connections', name: 'Menos conexões', text: 'Manda a requisição para a réplica com menos requisições em andamento (inflight). Uma réplica lenta acumula conexões abertas e passa a receber menos tráfego sozinha, sem configuração.' },
  { id: 'weighted', name: 'Ponderado', text: 'Cada réplica recebe tráfego proporcional ao seu peso (smooth weighted round robin). Peso 5 recebe cinco vezes mais que peso 1. Serve quando as máquinas têm tamanhos diferentes.' },
  { id: 'ip_hash', name: 'IP hash (sticky)', text: 'O mesmo cliente (IP ou cabeçalho X-Client-Id) cai sempre na mesma réplica, escolhida por hash. Bom para cache local ou sessão em memória; se a réplica cair, os clientes dela mudam de casa.' },
  { id: 'random', name: 'Aleatório', text: 'Sorteia uma réplica saudável a cada requisição. Com muito tráfego a divisão fica parecida com round robin, sem guardar estado entre requisições.' },
]

const SCENARIOS: { id: string; name: string; lesson: string }[] = [
  { id: 'baseline', name: 'Linha de base', lesson: 'Tudo normal: round robin, pesos 1, sem falhas. As três faixas de tráfego ficam quase iguais e o p95 fica estável. Esta é a sua referência.' },
  { id: 'node_down', name: 'Réplica fora', lesson: 'B passa a responder 503. Em até 4 s o health check marca B como fora (2 falhas), o nó fica cinza no fluxo, e as requisições que caíram em B antes disso aparecem com retry nos traces.' },
  { id: 'slow_node', name: 'Réplica lenta', lesson: 'C ganha 400 ms de atraso e a estratégia vira menos conexões. O "em curso" de C sobe, a fatia de tráfego dele cai e o p95 geral sobe pouco.' },
  { id: 'flaky_node', name: 'Réplica instável', lesson: 'A falha 30% das vezes com 500. O contador de retries sobe, os traces mostram duas tentativas (A em vermelho, depois outra réplica) e a taxa de erro final fica perto de zero. Exceção: o checkout (POST) não é repetido, porque repetir uma compra poderia cobrar duas vezes.' },
  { id: 'weighted', name: 'Pesos 5:3:1', lesson: 'Pesos A=5, B=3, C=1 com estratégia ponderada. Veja no gráfico empilhado e na espessura das linhas do fluxo a proporção 5:3:1.' },
  { id: 'sticky', name: 'Sessão fixa', lesson: 'Estratégia IP hash. Rode um teste de carga com vários clientes e abra Usuários: cada cliente fica preso a uma réplica só (coluna Fixo = sim).' },
]

const NAV = [
  ['overview', 'Visão geral'], ['nodes', 'Réplicas'], ['strategy', 'Estratégia'], ['flow', 'Fluxo'],
  ['charts', 'Gráficos'], ['traces', 'Traces'], ['users', 'Usuários'], ['events', 'Eventos'],
  ['scenarios', 'Cenários'], ['load', 'Teste de carga'],
] as const
const NAV_IDS = NAV.map(([id]) => id)

const strategyName = (id: string) => STRATEGIES.find((st) => st.id === id)?.name ?? id

// LB events shown in Portuguese: badge, tone and a sentence rebuilt from the English message (unknown shapes pass through).
const FAULT_PT: Record<string, string> = { down: 'fora do ar', slow: 'lenta', flaky: 'instável' }
type Tone = 'ok' | 'warn' | 'err' | undefined
function eventInfo(e: LbEvent): [string, Tone, string] {
  const m = e.message
  let r: RegExpMatchArray | null
  if ((r = m.match(/^Backend (\S+) marked unhealthy \((\d+) failures?\)/))) return ['Réplica fora', 'warn', `Réplica ${r[1]} marcada como fora (${r[2]} falhas)`]
  if ((r = m.match(/^Backend (\S+) marked healthy/))) return ['Réplica de volta', 'ok', `Réplica ${r[1]} marcada como saudável`]
  if ((r = m.match(/^Backend (\S+) fault (\w+)/))) return r[2] === 'none'
    ? ['Falha removida', undefined, `Réplica ${r[1]} voltou ao normal`]
    : ['Falha simulada', 'err', `Réplica ${r[1]} ${FAULT_PT[r[2]] ?? r[2]}`]
  if ((r = m.match(/^Strategy set to (\S+)/))) return ['Estratégia alterada', undefined, `Estratégia: ${strategyName(r[1])}`]
  if ((r = m.match(/^Retries set to (\d+)/))) return ['Configuração', undefined, `Retries: ${r[1]}`]
  if ((r = m.match(/^Backend (\S+) weight (\d+)/))) return ['Configuração', undefined, `Réplica ${r[1]} com peso ${r[2]}`]
  if ((r = m.match(/^Backend (\S+) (enabled|disabled)/))) return ['Configuração', undefined, `Réplica ${r[1]} ${r[2] === 'enabled' ? 'ativada' : 'desativada (drenando)'}`]
  if ((r = m.match(/^Scenario (\S+) applied/))) return ['Cenário aplicado', undefined, `Cenário ${SCENARIOS.find((sc) => sc.id === r![1])?.name ?? r[1]}`]
  if ((r = m.match(/^Simulation \S+ started: (\d+) requests, concurrency (\d+), (\S+)/))) return ['Teste de carga', undefined, `Iniciado: ${r[1]} requisições, ${r[2]} em paralelo, ${r[3]}`]
  if ((r = m.match(/^Simulation \S+ done: (\d+) ok, (\d+) failed/))) return ['Teste de carga', undefined, `Concluído: ${r[1]} ok, ${r[2]} com falha`]
  return [({ retry: 'Retry', reset: 'Contadores zerados' } as Record<string, string>)[e.kind] ?? e.kind, undefined, m]
}

// Marks the section in view (sidebar / mobile strip): the last section whose top passed the probe line.
function useActiveSection(ids: readonly string[], ready: boolean) {
  const [active, setActive] = useState(ids[0])
  useEffect(() => {
    const update = () => {
      const bottom = window.scrollY > 0 && window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2
      let cur = ids[0]
      for (const id of ids) if ((document.getElementById(id)?.getBoundingClientRect().top ?? Infinity) <= 120) cur = id
      setActive(bottom ? ids[ids.length - 1] : cur)
    }
    update()
    window.addEventListener('scroll', update, { passive: true })
    window.addEventListener('resize', update)
    return () => { window.removeEventListener('scroll', update); window.removeEventListener('resize', update) }
  }, [ids, ready])
  return active
}

type Snapshot = { state: LbState; points: Point[]; traces: Trace[]; events: LbEvent[] }

const fetchAll = async (): Promise<Snapshot> => {
  const [state, points, traces, events] = await Promise.all([
    api<LbState>('/lb/state'), api<Point[]>('/lb/timeseries'),
    api<Trace[]>('/lb/traces?limit=300'), api<LbEvent[]>('/lb/events?limit=50'),
  ])
  return { state, points, traces, events }
}

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} className="section" aria-labelledby={`${id}-h`}>
      <h2 id={`${id}-h`}>{title}</h2>
      {children}
    </section>
  )
}

export default function Admin() {
  const [paused, setPaused] = useState(false)
  useEffect(() => { document.title = 'LB Lab · Painel' }, [])
  const { data, error } = usePoll(fetchAll, 1000, paused)
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null)
  const [lesson, setLesson] = useState<{ id: string; applied: string[] } | null>(null)

  const run = useCallback((p: Promise<unknown>, ok: string) => {
    p.then(() => setNotice({ ok: true, text: ok }), (e: Error) => setNotice({ ok: false, text: e.message }))
  }, [])

  const active = useActiveSection(NAV_IDS, !!data)
  const navRef = useRef<HTMLElement>(null)
  useEffect(() => {
    // mobile strip: keep the active item in view without scrolling the page
    const nav = navRef.current, a = nav?.querySelector<HTMLElement>('[aria-current]')
    if (nav && a && nav.scrollWidth > nav.clientWidth) nav.scrollTo({ left: a.offsetLeft - nav.clientWidth / 2 + a.offsetWidth / 2, behavior: 'smooth' })
  }, [active])

  // Two-step reset: first click arms for 4 s.
  const [confirmReset, setConfirmReset] = useState(false)
  useEffect(() => {
    if (!confirmReset) return
    const t = setTimeout(() => setConfirmReset(false), 4000)
    return () => clearTimeout(t)
  }, [confirmReset])
  const reset = () => {
    if (!confirmReset) { setConfirmReset(true); return }
    setConfirmReset(false)
    run(api('/lb/reset', 'POST', {}), 'Contadores zerados')
  }

  const [dark, setDark] = useDarkTheme()
  const s = data?.state
  const ids = s?.backends.map((b) => b.id) ?? []
  const lastP95 = [...(data?.points ?? [])].reverse().find((p) => p.rps > 0)?.p95_ms
  const healthy = s?.backends.filter((b) => b.healthy && b.enabled).length ?? 0

  return (
    <div className={`admin${dark ? ' theme-dark' : ''}`}>
      <aside className="side">
        <div className="side__brand"><Wordmark size={18} /><small>Painel</small></div>
        <nav className="side__nav" aria-label="Seções do painel" ref={navRef}>
          {NAV.map(([id, label]) => (
            <a key={id} href={`#${id}`} aria-current={active === id ? 'location' : undefined}>{label}</a>
          ))}
          <Link to="/" className="side__foot">Loja</Link>
          <Link to="/design">Design system</Link>
        </nav>
      </aside>

      <main className="main">
        <header className="bar">
          <h1>Load balancer</h1>
          {error ? <Badge tone="err"><span className="dot" /> offline</Badge>
            : data ? <Badge tone="ok"><span className="dot live" /> {healthy}/{ids.length} saudáveis · {strategyName(s!.strategy)}</Badge>
            : <Badge>conectando…</Badge>}
          <span className="bar__notice" role="status">
            {notice && <span style={{ color: notice.ok ? 'var(--c-ok)' : 'var(--c-err)' }}>{notice.text}</span>}
          </span>
          <Toggle label="Tema escuro" checked={dark} onChange={setDark} />
          <Toggle label="Atualização ao vivo" checked={!paused} onChange={(v) => setPaused(!v)} />
          <Button small variant="danger" aria-pressed={confirmReset} onClick={reset}>{confirmReset ? 'Confirmar zerar' : 'Zerar'}</Button>
        </header>

        {error && <ErrorState error={error} />}
        {!data ? (!error && <p className="muted" role="status">Conectando ao LB…</p>) : (
          <>
            <Section id="overview" title="Visão geral">
              <div className="kpis">
                <Stat label="Req/s" value={s!.totals.rps_1s.toFixed(1)} />
                <Stat label="Total" value={s!.totals.requests} />
                <Stat label="Taxa de erro" value={`${(s!.totals.requests ? (s!.totals.errors / s!.totals.requests) * 100 : 0).toFixed(1)}%`} />
                <Stat label="Retries" value={s!.totals.retries} />
                <Stat label="p95" value={lastP95 !== undefined ? `${Math.round(lastP95)} ms` : 'n/d'} />
                <Stat label="Réplicas ativas" value={`${healthy}/${ids.length}`} />
              </div>
            </Section>

            <Section id="nodes" title="Réplicas">
              {s!.backends.length ? <Nodes backends={s!.backends} run={run} /> : <EmptyState title="Nenhuma réplica configurada" />}
            </Section>

            <Section id="strategy" title="Estratégia">
              <fieldset className="strategies">
                <legend className="sr-only">Estratégia de balanceamento</legend>
                {STRATEGIES.map((st) => (
                  <label key={st.id} className="card strategy">
                    <input type="radio" name="strategy" className="sr-only" value={st.id} checked={s!.strategy === st.id}
                      onChange={() => run(api('/lb/strategy', 'PUT', { strategy: st.id }), `Estratégia: ${st.name}`)} />
                    <strong>{st.name}</strong>
                    <span>{st.text}</span>
                  </label>
                ))}
              </fieldset>
            </Section>

            <Section id="flow" title="Fluxo ao vivo">
              <div className="card">
                <Flow backends={s!.backends} traces={data.traces} points={data.points} />
                <p className="muted legend">
                  <span className="dot" style={{ color: 'var(--c-ok)' }} /> sucesso
                  <span className="dot" style={{ color: 'var(--c-err)' }} /> falha (antes do retry)
                  <span className="dot" style={{ color: 'var(--c-warn)' }} /> 4xx · espessura = fatia do tráfego nos últimos 10 s
                </p>
              </div>
            </Section>

            <Section id="charts" title="Gráficos">
              <Charts points={data.points} ids={ids} />
            </Section>

            <Section id="traces" title="Traces">
              <Traces traces={data.traces} ids={ids} />
            </Section>

            <Section id="users" title="Usuários">
              <p className="muted">Clientes vistos nos últimos {data.traces.length} traces, agrupados pelo campo client. Com IP hash, cada um deve ficar numa réplica só.</p>
              <Users traces={data.traces} />
            </Section>

            <Section id="events" title="Eventos">
              {data.events.length === 0 ? <EmptyState title="Sem eventos" /> : (
                <ol className="events">
                  {data.events.map((e, i) => {
                    const [label, tone, text] = eventInfo(e)
                    return (
                      <li key={`${e.ts}-${i}`}>
                        <span className="mono muted">{new Date(e.ts * 1000).toLocaleTimeString('pt-BR')}</span>
                        <Badge tone={tone}>{label}</Badge>
                        <span>{text}</span>
                      </li>
                    )
                  })}
                </ol>
              )}
            </Section>
          </>
        )}

        <Section id="scenarios" title="Cenários">
          <div className="scenarios">
            {SCENARIOS.map((sc) => (
              <article key={sc.id} className="card scenario" aria-current={lesson?.id === sc.id}>
                <h3>{sc.name}</h3>
                <p><strong>O que observar:</strong> {sc.lesson}</p>
                <Button small aria-label={`Aplicar cenário ${sc.name}`} onClick={() => run(
                  api<{ applied: string[] }>(`/lb/scenarios/${sc.id}`, 'POST', {}).then((r) => setLesson({ id: sc.id, applied: r.applied })),
                  `Cenário aplicado: ${sc.name}`,
                )}>Aplicar</Button>
                {lesson?.id === sc.id && (
                  <ul className="applied mono">{lesson.applied.map((m, i) => <li key={i}>{m}</li>)}</ul>
                )}
              </article>
            ))}
          </div>
        </Section>

        <Section id="load" title="Teste de carga">
          <LoadTest />
        </Section>
      </main>
    </div>
  )
}
