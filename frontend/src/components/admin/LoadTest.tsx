import { useEffect, useState, type FormEvent } from 'react'
import { api } from '../../lib/api'
import type { SimRequest, SimStatus } from '../../lib/types'
import { Badge, Button, ErrorState, Field, Stat } from '../ui'
import { nodeColor } from './colors'

export function LoadTest() {
  const [form, setForm] = useState<SimRequest>({ requests: 200, concurrency: 20, path: '/api/work?ms=40', clients: 50 })
  const [simId, setSimId] = useState<string | null>(null)
  const [sim, setSim] = useState<SimStatus | null>(null)
  const [error, setError] = useState<Error | null>(null)
  const [errorTitle, setErrorTitle] = useState('Sem resposta')

  useEffect(() => {
    if (!simId) return
    let alive = true
    let timer: ReturnType<typeof setTimeout>
    const tick = async () => {
      try {
        const s = await api<SimStatus>(`/lb/simulate/${encodeURIComponent(simId)}`)
        if (!alive) return
        setSim(s)
        if (s.status === 'running') timer = setTimeout(tick, 500)
      } catch (e) { if (alive) setError(e as Error) }
    }
    tick()
    return () => { alive = false; clearTimeout(timer) }
  }, [simId])

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null); setSim(null)
    try {
      const r = await api<{ sim_id: string }>('/lb/simulate', 'POST', form)
      setSimId(r.sim_id)
    } catch (err) {
      const busy = (err as { status?: number }).status === 409
      setError(busy ? new Error('Já existe um teste rodando. Espere terminar.') : err as Error)
      setErrorTitle(busy ? 'Teste já em andamento' : 'Sem resposta')
    }
  }
  const num = (k: keyof SimRequest) => (e: { target: { value: string } }) => setForm({ ...form, [k]: Number(e.target.value) })
  const running = sim?.status === 'running' || (simId !== null && !sim && !error)
  const done = sim ? sim.ok + sim.failed : 0

  return (
    <div className="loadtest">
      <form className="card loadtest__form" onSubmit={submit}>
        <Field label="Requisições" type="number" min={1} max={5000} required value={form.requests} onChange={num('requests')} />
        <Field label="Concorrência" type="number" min={1} max={200} required value={form.concurrency} onChange={num('concurrency')} />
        <Field label="Clientes" type="number" min={1} max={1000} required value={form.clients} onChange={num('clients')} />
        <Field label="Rota" required pattern="/api/.*" value={form.path} onChange={(e) => setForm({ ...form, path: e.target.value })} />
        <Button type="submit" busy={running} disabled={running}>{running ? 'Rodando…' : 'Disparar'}</Button>
      </form>
      {error && <ErrorState error={error} title={errorTitle} />}
      {sim && (
        <div className="card" aria-live="polite">
          <div className="row">
            <Badge tone={sim.status === 'done' ? 'ok' : 'warn'}>{sim.status === 'done' ? 'concluído' : 'rodando'}</Badge>
            <span className="mono">{sim.sim_id}</span>
          </div>
          <progress max={form.requests} value={done} aria-label="Progresso do teste" />
          <div className="kpis kpis--sm">
            <Stat label="Enviadas" value={sim.sent} />
            <Stat label="OK" value={sim.ok} />
            <Stat label="Falhas" value={sim.failed} />
            <Stat label="p50" value={`${Math.round(sim.p50_ms)} ms`} />
            <Stat label="p95" value={`${Math.round(sim.p95_ms)} ms`} />
            <Stat label="Tempo" value={`${sim.elapsed_s.toFixed(1)} s`} />
          </div>
          <div className="split split--big" role="img"
            aria-label={`Distribuição: ${Object.entries(sim.by_backend).map(([id, n]) => `${id} ${n}`).join(', ')}`}
            title={`Distribuição: ${Object.entries(sim.by_backend).map(([id, n]) => `${id} ${n}`).join(', ')}`}>
            {Object.entries(sim.by_backend).sort(([a], [b]) => a.localeCompare(b)).map(([id, n]) => (
              <span key={id} style={{ flex: n, background: nodeColor(id) }}>{id} · {n}</span>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
