// Fixed color per replica id; ids outside A-C fall back to muted.
const VARS: Record<string, string> = { A: 'var(--c-node-a)', B: 'var(--c-node-b)', C: 'var(--c-node-c)' }
export const nodeColor = (id: string) => VARS[id] ?? 'var(--c-fg-muted)'
