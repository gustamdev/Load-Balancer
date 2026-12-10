// Shapes from docs/api/contract.md (source of truth).
export type Product = {
  id: string; name: string; category: string; price: number
  color: string; accent: string; stock: number
}
export type FaultMode = 'none' | 'down' | 'slow' | 'flaky'
export type Fault = { mode: FaultMode; latency_ms: number; error_rate: number }
export type Strategy = 'round_robin' | 'least_connections' | 'weighted' | 'ip_hash' | 'random'
export type Backend = {
  id: string; url: string; healthy: boolean; enabled: boolean; weight: number
  inflight: number; total: number; errors: number; avg_ms: number; p95_ms: number
  fault: Fault; last_check_ms: number; consecutive_failures: number
}
export type LbState = {
  strategy: Strategy; retries: number; backends: Backend[]
  totals: { requests: number; errors: number; retries: number; rps_1s: number; uptime_s: number }
}
export type Attempt = { backend: string; status: number; ms: number; error: string | null }
export type Span = { name: string; start_ms: number; dur_ms: number }
export type Trace = {
  trace_id: string; ts: number; method: string; path: string; client: string
  status: number; backend: string; strategy: Strategy
  attempts: Attempt[]; spans: Span[]; total_ms: number
}
export type Point = { t: number; rps: number; errors: number; p95_ms: number; by_backend: Record<string, number> }
export type LbEvent = { ts: number; kind: string; message: string }
export type SimRequest = { requests: number; concurrency: number; path: string; clients: number }
export type SimStatus = {
  sim_id: string; status: 'running' | 'done'; sent: number; ok: number; failed: number
  by_backend: Record<string, number>; p50_ms: number; p95_ms: number; elapsed_s: number
}
