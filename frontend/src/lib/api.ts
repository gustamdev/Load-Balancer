export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message) }
}

const OFFLINE = 'Load balancer fora do ar. Rode ./start.sh e tente de novo.'

export async function api<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  let res: Response
  try {
    res = await fetch(path, {
      method,
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw new ApiError(0, OFFLINE)
  }
  const data: unknown = await res.json().catch(() => null)
  if (!res.ok) {
    const detail = (data as { detail?: unknown } | null)?.detail
    // Vite proxy answers 5xx with no JSON when port 8000 is down.
    const msg = typeof detail === 'string' ? detail : res.status >= 500 ? OFFLINE : `HTTP ${res.status}`
    throw new ApiError(res.status, msg)
  }
  return data as T
}
