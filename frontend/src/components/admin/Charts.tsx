import { Area, AreaChart, Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { Point } from '../../lib/types'
import { nodeColor } from './colors'
import { Rid } from '../ui'

const axis = { stroke: 'var(--c-fg-muted)', fontSize: 11 }
const tip = { contentStyle: { background: 'var(--c-surface-2)', border: '1px solid var(--c-border)', fontSize: 12 }, labelFormatter: (s: unknown) => `${s} s` }

export function Charts({ points, ids }: { points: Point[]; ids: string[] }) {
  const last = points.at(-1)?.t ?? 0
  const data = points.map((p) => ({ s: p.t - last, p95: p.p95_ms, errors: p.errors, ...p.by_backend }))

  return (
    <div className="charts">
      <figure className="card chart">
        <figcaption>Req/s por réplica (60 s)</figcaption>
        <p className="legend">{ids.map((id) => <span key={id} className="legend__item"><Rid id={id} /> Réplica {id}</span>)}</p>
        <ResponsiveContainer width="100%" height={180}>
          <AreaChart data={data}>
            <CartesianGrid stroke="var(--c-border)" vertical={false} />
            <XAxis dataKey="s" {...axis} />
            <YAxis {...axis} width={32} allowDecimals={false} />
            <Tooltip {...tip} />
            {ids.map((id) => (
              <Area key={id} dataKey={id} name={`Réplica ${id}`} stackId="1" type="monotone" isAnimationActive={false}
                stroke={nodeColor(id)} fill={nodeColor(id)} fillOpacity={0.5} />
            ))}
          </AreaChart>
        </ResponsiveContainer>
      </figure>
      <figure className="card chart">
        <figcaption>Latência p95 (ms)</figcaption>
        <ResponsiveContainer width="100%" height={180}>
          <LineChart data={data}>
            <CartesianGrid stroke="var(--c-border)" vertical={false} />
            <XAxis dataKey="s" {...axis} />
            <YAxis {...axis} width={40} />
            <Tooltip {...tip} />
            <Line dataKey="p95" name="p95" dot={false} stroke="var(--c-fg)" strokeWidth={2} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </figure>
      <figure className="card chart">
        <figcaption>Erros por segundo</figcaption>
        <ResponsiveContainer width="100%" height={180}>
          <BarChart data={data}>
            <CartesianGrid stroke="var(--c-border)" vertical={false} />
            <XAxis dataKey="s" {...axis} />
            <YAxis {...axis} width={32} allowDecimals={false} />
            <Tooltip {...tip} />
            <Bar dataKey="errors" name="erros" fill="var(--c-err)" isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </figure>
    </div>
  )
}
