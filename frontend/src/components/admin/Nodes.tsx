import { useEffect, useRef, useState } from 'react'
import { api } from '../../lib/api'
import type { Backend, Fault, FaultMode } from '../../lib/types'
import { Badge, Button, Rid, Toggle } from '../ui'
import { nodeColor } from './colors'

type Run = (p: Promise<unknown>, ok: string) => void
const MODES: { mode: FaultMode; label: string }[] = [
  { mode: 'none', label: 'Normal' }, { mode: 'down', label: 'Fora' },
  { mode: 'slow', label: 'Lento' }, { mode: 'flaky', label: 'Instável' },
]

function NodeCard({ b, run }: { b: Backend; run: Run }) {
  const [weight, setWeight] = useState<number | null>(null) // draft while dragging, so polling does not fight the slider
  const [fault, setFault] = useState<Fault>(b.fault)
  const errPct = b.total ? (b.errors / b.total) * 100 : 0
  const status = !b.enabled ? ['warn', 'drenado'] as const : b.healthy ? ['ok', 'saudável'] as const : ['err', 'fora'] as const

  // Save on change, debounced: works for mouse, keyboard and assistive tech alike.
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])
  const changeWeight = (w: number) => {
    setWeight(w)
    clearTimeout(timer.current)
    timer.current = setTimeout(() =>
      run(api(`/lb/backends/${b.id}`, 'PATCH', { weight: w }).finally(() => setWeight(null)), `Peso de ${b.id} = ${w}`), 300)
  }
  const modeLabel = (m: FaultMode) => MODES.find((x) => x.mode === m)?.label ?? m

  return (
    <article className="card node" style={{ borderTop: `2px solid ${nodeColor(b.id)}` }}>
      <header className="node__head">
        <h3><Rid id={b.id} /> Réplica {b.id}</h3>
        <Badge tone={status[0]}><span className="dot" /> {status[1]}</Badge>
      </header>
      <p className="mono muted">{b.url} · check {b.last_check_ms.toFixed(1)} ms · falhas seguidas {b.consecutive_failures}</p>
      <dl className="node__stats">
        <div><dt>Em curso</dt><dd>{b.inflight}</dd></div>
        <div><dt>Total</dt><dd>{b.total}</dd></div>
        <div><dt>Erros</dt><dd>{b.errors} <small>({errPct.toFixed(1)}%)</small></dd></div>
        <div><dt>Média</dt><dd>{b.avg_ms.toFixed(0)} ms</dd></div>
        <div><dt>p95</dt><dd>{b.p95_ms.toFixed(0)} ms</dd></div>
      </dl>
      <label className="field">
        <span>Peso: {weight ?? b.weight}</span>
        <input type="range" min={1} max={10} value={weight ?? b.weight}
          onChange={(e) => changeWeight(Number(e.target.value))} />
      </label>
      <Toggle label="Receber tráfego" checked={b.enabled}
        onChange={(v) => run(api(`/lb/backends/${b.id}`, 'PATCH', { enabled: v }), `${b.id} ${v ? 'ativado' : 'drenado'}`)} />
      <fieldset className="fault">
        <legend>Falha simulada <small className="muted">(atual: {modeLabel(b.fault.mode)})</small></legend>
        <div className="seg" role="group" aria-label={`Modo de falha da réplica ${b.id}`}>
          {MODES.map((m) => (
            <Button key={m.mode} small variant="ghost" aria-pressed={fault.mode === m.mode}
              onClick={() => setFault({ ...fault, mode: m.mode })}>{m.label}</Button>
          ))}
        </div>
        {fault.mode === 'slow' && (
          <label className="field"><span>Atraso (ms)</span>
            <input className="input" type="number" min={0} max={5000} value={fault.latency_ms}
              onChange={(e) => setFault({ ...fault, latency_ms: Number(e.target.value) })} /></label>
        )}
        {fault.mode === 'flaky' && (
          <label className="field"><span>Taxa de erro (0 a 1)</span>
            <input className="input" type="number" min={0} max={1} step={0.05} value={fault.error_rate}
              onChange={(e) => setFault({ ...fault, error_rate: Number(e.target.value) })} /></label>
        )}
        <Button small aria-label={`Aplicar falha na réplica ${b.id}`} onClick={() => run(api(`/lb/backends/${b.id}/fault`, 'POST', fault), `Falha em ${b.id}: ${modeLabel(fault.mode)}`)}>
          Aplicar
        </Button>
      </fieldset>
    </article>
  )
}

export function Nodes({ backends, run }: { backends: Backend[]; run: Run }) {
  return <div className="nodes">{backends.map((b) => <NodeCard key={b.id} b={b} run={run} />)}</div>
}
