import { useSyncExternalStore } from 'react'

const q = window.matchMedia('(prefers-reduced-motion: reduce)')

export function useReducedMotion() {
  return useSyncExternalStore(
    (cb) => { q.addEventListener('change', cb); return () => q.removeEventListener('change', cb) },
    () => q.matches,
  )
}
