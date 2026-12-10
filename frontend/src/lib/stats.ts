import type { Point, Trace } from './types'

export type ClientRow = {
  client: string; requests: number; errors: number
  byBackend: Record<string, number>; top: string; sticky: boolean
}

// Per-client view of the traces we hold: who sent what, and which replica answered.
export function clientStats(traces: Trace[]): ClientRow[] {
  const rows = new Map<string, ClientRow>()
  for (const t of traces) {
    const r = rows.get(t.client) ?? { client: t.client, requests: 0, errors: 0, byBackend: {}, top: '', sticky: false }
    r.requests++
    if (t.status >= 500) r.errors++
    if (t.backend) r.byBackend[t.backend] = (r.byBackend[t.backend] ?? 0) + 1
    rows.set(t.client, r)
  }
  for (const r of rows.values()) {
    const entries = Object.entries(r.byBackend).sort((a, b) => b[1] - a[1])
    r.top = entries[0]?.[0] ?? 'n/d'
    r.sticky = entries.length === 1 && r.requests > 1
  }
  return [...rows.values()].sort((a, b) => b.requests - a.requests)
}

// Share of traffic per backend over the last `seconds` points (0..1).
export function backendShare(points: Point[], seconds = 10): Record<string, number> {
  const sum: Record<string, number> = {}
  let total = 0
  for (const p of points.slice(-seconds)) {
    for (const [id, n] of Object.entries(p.by_backend)) { sum[id] = (sum[id] ?? 0) + n; total += n }
  }
  for (const id in sum) sum[id] = total ? sum[id] / total : 0
  return sum
}
