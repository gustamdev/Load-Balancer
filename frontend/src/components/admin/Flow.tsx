import { useEffect, useRef } from 'react'
import type { Backend, Point, Trace } from '../../lib/types'
import { backendShare } from '../../lib/stats'
import { useReducedMotion } from '../../lib/useReducedMotion'
import { nodeColor } from './colors'

const W = 640, H = 280
const CLIENT = [70, 140] as const
const LB = [300, 140] as const
const SVG_NS = 'http://www.w3.org/2000/svg'
const DOT_MS = 1100

type XY = readonly [number, number]

// Moves one circle along a polyline with requestAnimationFrame, then removes it.
function spawnDot(layer: SVGGElement, pts: XY[], color: string, delay: number) {
  const c = document.createElementNS(SVG_NS, 'circle')
  c.setAttribute('r', '5')
  c.setAttribute('fill', color)
  c.style.opacity = '0'
  layer.appendChild(c)
  const lens = pts.slice(1).map((p, i) => Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]))
  const total = lens.reduce((a, b) => a + b, 0)
  const start = performance.now() + delay
  const step = (now: number) => {
    if (!c.isConnected) return
    const t = (now - start) / DOT_MS
    if (t >= 1) { c.remove(); return }
    if (t >= 0) {
      let d = t * total, i = 0
      while (i < lens.length - 1 && d > lens[i]) d -= lens[i++]
      const k = lens[i] ? d / lens[i] : 0
      c.setAttribute('cx', String(pts[i][0] + (pts[i + 1][0] - pts[i][0]) * k))
      c.setAttribute('cy', String(pts[i][1] + (pts[i + 1][1] - pts[i][1]) * k))
      c.style.opacity = '1'
    }
    requestAnimationFrame(step)
  }
  requestAnimationFrame(step)
}

export function Flow({ backends, traces, points }: { backends: Backend[]; traces: Trace[]; points: Point[] }) {
  const layer = useRef<SVGGElement>(null)
  const seen = useRef<Set<string> | null>(null)
  const reduced = useReducedMotion()
  const pos: Record<string, XY> = {}
  backends.forEach((b, i) => { pos[b.id] = [560, backends.length > 1 ? 50 + (i * 180) / (backends.length - 1) : 140] })
  const share = backendShare(points)

  useEffect(() => {
    const g = layer.current
    if (!g) return
    if (!seen.current) { seen.current = new Set(traces.map((t) => t.trace_id)); return } // no burst on first load
    const fresh = traces.filter((t) => !seen.current!.has(t.trace_id))
    fresh.forEach((t) => seen.current!.add(t.trace_id))
    if (seen.current.size > 5000) seen.current = new Set(traces.map((t) => t.trace_id))
    if (reduced) return
    // shortcut: at most 40 dots per poll, enough to read the pattern
    fresh.slice(0, 40).forEach((t, n) => {
      t.attempts.forEach((a, i) => {
        const to = pos[a.backend]
        if (!to) return
        const failed = a.error !== null || a.status >= 500
        const color = failed ? 'var(--c-err)' : a.status >= 400 ? 'var(--c-warn)' : 'var(--c-ok)'
        spawnDot(g, [CLIENT, LB, to], color, n * 25 + i * 450)
      })
    })
  }, [traces])

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="flow" role="img"
      aria-label={`Fluxo: cliente, load balancer e ${backends.length} réplicas. ${backends.map((b) => `${b.id} ${b.healthy ? 'saudável' : 'fora'}, ${Math.round((share[b.id] ?? 0) * 100)}% do tráfego`).join('; ')}.`}>
      <line x1={CLIENT[0]} y1={CLIENT[1]} x2={LB[0]} y2={LB[1]} className="flow__edge" strokeWidth={4} />
      {backends.map((b) => (
        <line key={b.id} x1={LB[0]} y1={LB[1]} x2={pos[b.id][0]} y2={pos[b.id][1]}
          className="flow__edge" style={b.healthy && b.enabled ? { stroke: nodeColor(b.id) } : undefined}
          strokeWidth={2 + (share[b.id] ?? 0) * 14} strokeDasharray={b.enabled ? undefined : '6 6'} />
      ))}
      <g ref={layer} />
      <g className="flow__node">
        <rect x={CLIENT[0] - 45} y={CLIENT[1] - 24} width={90} height={48} rx={4} />
        <text x={CLIENT[0]} y={CLIENT[1] + 5}>Cliente</text>
      </g>
      <g className="flow__node flow__node--lb">
        <rect x={LB[0] - 55} y={LB[1] - 30} width={110} height={60} rx={4} />
        <text x={LB[0]} y={LB[1] + 6}>LB :8000</text>
      </g>
      {backends.map((b) => {
        const [x, y] = pos[b.id]
        const off = !b.healthy || !b.enabled
        return (
          <g key={b.id} className="flow__node">
            {/* down/drained: dim the border only, text keeps full contrast */}
            <rect x={x - 45} y={y - 24} width={90} height={48} rx={4} style={{ stroke: off ? 'var(--c-border)' : nodeColor(b.id) }} strokeDasharray={off ? '4 4' : undefined} />
            <text x={x} y={y - 2}>{b.id}</text>
            <text x={x} y={y + 14} className="flow__sub">
              {!b.healthy ? 'fora' : !b.enabled ? 'drenado' : `${Math.round((share[b.id] ?? 0) * 100)}%`}
            </text>
          </g>
        )
      })}
    </svg>
  )
}
