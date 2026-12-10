import { useMemo, useState } from 'react'
import type { Trace } from '../../lib/types'
import { clientStats } from '../../lib/stats'
import { Badge, EmptyState, Rid } from '../ui'
import { nodeColor } from './colors'

type StatusFilter = 'all' | '2xx' | '4xx' | '5xx' | 'retry'
const time = (ts: number) => new Date(ts * 1000).toLocaleTimeString('pt-BR')
const tone = (s: number) => (s >= 500 ? 'err' : s >= 400 ? 'warn' : 'ok')

function matches(t: Trace, f: StatusFilter) {
  if (f === 'retry') return t.attempts.length > 1
  if (f === '2xx') return t.status < 400
  if (f === '4xx') return t.status >= 400 && t.status < 500
  if (f === '5xx') return t.status >= 500
  return true
}

function Waterfall({ t }: { t: Trace }) {
  const total = Math.max(t.total_ms, 0.001)
  return (
    <div className="card waterfall">
      <h3>Trace <span className="mono">{t.trace_id}</span></h3>
      <p className="muted mono">{t.method} {t.path} · {t.client} · {t.strategy} · {t.total_ms.toFixed(1)} ms</p>
      <ol className="wf">
        {t.spans.map((s, i) => {
          const failed = t.attempts.find((a) => s.name === `upstream ${a.backend}` && (a.error || a.status >= 500))
          return (
            <li key={i} className="wf__row">
              <span className="wf__name mono">{s.name}</span>
              <span className="wf__track">
                <span className="wf__bar" style={{
                  left: `${(s.start_ms / total) * 100}%`, width: `max(2px, ${(s.dur_ms / total) * 100}%)`,
                  background: failed ? 'var(--c-err)' : 'var(--c-fg-muted)',
                }} />
              </span>
              <span className="mono num">{s.dur_ms.toFixed(1)} ms</span>
            </li>
          )
        })}
      </ol>
      <h3>Tentativas</h3>
      <ol className="attempts">
        {t.attempts.map((a, i) => (
          <li key={i}>
            <Rid id={a.backend} /> Réplica {a.backend}{' '}
            <Badge tone={a.error || a.status >= 500 ? 'err' : 'ok'}>{a.status || 'sem resposta'}</Badge>{' '}
            <span className="mono">{a.ms.toFixed(1)} ms</span>
            {a.error && <span className="muted"> · {a.error}</span>}
            {i < t.attempts.length - 1 && <strong className="retry"> → retry</strong>}
          </li>
        ))}
      </ol>
    </div>
  )
}

export function Traces({ traces, ids }: { traces: Trace[]; ids: string[] }) {
  const [backend, setBackend] = useState('all')
  const [status, setStatus] = useState<StatusFilter>('all')
  const [picked, setPicked] = useState<Trace | null>(null) // snapshot: survives the ring buffer moving on
  const rows = traces.filter((t) => (backend === 'all' || t.backend === backend) && matches(t, status)).slice(0, 100)

  return (
    <div className="traces">
      <div>
        <div className="filters">
          <label className="field"><span>Réplica</span>
            <select className="input" value={backend} onChange={(e) => setBackend(e.target.value)}>
              <option value="all">Todas</option>
              {ids.map((id) => <option key={id} value={id}>{id}</option>)}
            </select>
          </label>
          <label className="field"><span>Status</span>
            <select className="input" value={status} onChange={(e) => setStatus(e.target.value as StatusFilter)}>
              <option value="all">Todos</option><option value="2xx">2xx</option><option value="4xx">4xx</option>
              <option value="5xx">5xx</option><option value="retry">Com retry</option>
            </select>
          </label>
        </div>
        {rows.length === 0 ? <EmptyState title="Sem traces">Use a loja ou rode um teste de carga.</EmptyState> : (
          <div className="scroll">
            <table className="table">
              <thead><tr><th>Hora</th><th>Trace</th><th>Rota</th><th>Réplica</th><th>Status</th><th>Tent.</th><th>ms</th></tr></thead>
              <tbody>
                {rows.map((t) => (
                  <tr key={t.trace_id} aria-selected={picked?.trace_id === t.trace_id} onClick={() => setPicked(t)}>
                    <td>{time(t.ts)}</td>
                    <td><button type="button" className="link mono" onClick={() => setPicked(t)}>{t.trace_id}</button></td>
                    <td className="mono">{t.method} {t.path}</td>
                    <td>{t.backend ? <><Rid id={t.backend} /><span className="sr-only">{t.backend}</span></> : 'n/d'}</td>
                    <td><Badge tone={tone(t.status)}>{t.status}</Badge></td>
                    <td>{t.attempts.length > 1 ? <strong className="retry">{t.attempts.length}</strong> : 1}</td>
                    <td>{t.total_ms.toFixed(1)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {picked ? <Waterfall t={picked} /> : <EmptyState title="Escolha um trace">Clique numa linha para ver as etapas e as tentativas.</EmptyState>}
    </div>
  )
}

const split = (by: Record<string, number>) => Object.entries(by).map(([id, n]) => `${id}: ${n}`).join(', ')

export function Users({ traces }: { traces: Trace[] }) {
  const rows = useMemo(() => clientStats(traces), [traces])
  if (rows.length === 0) return <EmptyState title="Sem clientes">Os clientes aparecem conforme chegam traces.</EmptyState>
  return (
    <div className="scroll">
      <table className="table">
        <thead><tr><th>Cliente</th><th>Requisições</th><th>Erros</th><th>Distribuição</th><th>Réplica principal</th><th>Fixo?</th></tr></thead>
        <tbody>
          {rows.slice(0, 100).map((r) => (
            <tr key={r.client}>
              <td className="mono">{r.client}</td>
              <td>{r.requests}</td>
              <td>{r.errors}</td>
              <td>
                <span className="split" role="img" aria-label={split(r.byBackend)} title={split(r.byBackend)}>
                  {Object.entries(r.byBackend).map(([id, n]) => (
                    <span key={id} style={{ flex: n, background: nodeColor(id) }} />
                  ))}
                </span>
              </td>
              <td>{r.top === 'n/d' ? r.top : <><Rid id={r.top} /><span className="sr-only">{r.top}</span></>}</td>
              <td>{r.sticky ? <Badge tone="ok">sim</Badge> : 'não'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
