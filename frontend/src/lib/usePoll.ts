import { useEffect, useRef, useState } from 'react'

// Calls fn every `ms` until unmounted or paused. Keeps the last good data on error.
export function usePoll<T>(fn: () => Promise<T>, ms: number, paused = false) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<Error | null>(null)
  const fnRef = useRef(fn)
  useEffect(() => { fnRef.current = fn })

  useEffect(() => {
    if (paused) return
    let alive = true
    let timer: ReturnType<typeof setTimeout>
    const tick = async () => {
      try {
        const d = await fnRef.current()
        if (alive) { setData(d); setError(null) }
      } catch (e) {
        if (alive) setError(e as Error)
      }
      if (alive) timer = setTimeout(tick, ms)
    }
    tick()
    return () => { alive = false; clearTimeout(timer) }
  }, [ms, paused])

  return { data, error }
}
