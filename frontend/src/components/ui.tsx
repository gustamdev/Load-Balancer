import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { nodeColor } from './admin/colors'

type Variant = 'primary' | 'ghost' | 'danger'

export const Arrow = () => (
  <svg className="btn__arrow" width="16" height="16" viewBox="0 0 16 16" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.5">
    <path d="M1 8h13M9 3l5 5-5 5" />
  </svg>
)

export function Button({ variant = 'primary', small, block, arrow, busy, className = '', children, ...rest }:
  ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; small?: boolean; block?: boolean; arrow?: boolean; busy?: boolean }) {
  const cls = ['btn', variant !== 'primary' && `btn--${variant}`, small && 'btn--sm', block && 'btn--block', className]
    .filter(Boolean).join(' ')
  return (
    <button type="button" className={cls} aria-busy={busy || undefined} {...rest}>
      {children}{arrow && <Arrow />}
    </button>
  )
}

export function Badge({ tone, children }: { tone?: 'ok' | 'warn' | 'err'; children: ReactNode }) {
  return <span className={tone ? `badge badge--${tone}` : 'badge'}>{children}</span>
}

export function Stat({ label, value, hint }: { label: string; value: ReactNode; hint?: string }) {
  return (
    <div className="stat">
      <span className="stat__label">{label}</span>
      <span className="stat__value">{value}</span>
      {hint && <span className="muted" style={{ fontSize: 'var(--fs-2xs)' }}>{hint}</span>}
    </div>
  )
}

// Label stays fixed; the state is shown as separate text.
export function Toggle({ label, checked, onChange, disabled }:
  { label: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <span className="toggle">
      <button type="button" role="switch" aria-checked={checked} aria-label={label}
        disabled={disabled} onClick={() => onChange(!checked)} />
      <span aria-hidden>{label}</span>
      <span className="toggle__state" aria-hidden>{checked ? 'Ligado' : 'Desligado'}</span>
    </span>
  )
}

export function Field({ label, ...rest }: InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  return (
    <label className="field">
      <span>{label}</span>
      <input className="input" {...rest} />
    </label>
  )
}

export function ErrorState({ error, onRetry, title = 'Sem resposta' }: { error: Error; onRetry?: () => void; title?: string }) {
  return (
    <div className="state state--err" role="alert">
      <strong>{title}</strong>
      <span>{error.message}</span>
      {onRetry && <Button small variant="ghost" onClick={onRetry}>Tentar de novo</Button>}
    </div>
  )
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="state">
      <strong>{title}</strong>
      {children && <span className="muted">{children}</span>}
    </div>
  )
}

// Server logo: fixed artwork, not theme tokens. Same paths as public/favicon.svg.
export const Logo = ({ size = 24 }: { size?: number }) => (
  <svg className="logo" width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden>
    <rect width="32" height="32" fill="#141414" /><rect x=".5" y=".5" width="31" height="31" stroke="#3d3d3d" />
    <path fill="#fff" fillRule="evenodd" d="M6 4h20v6H6zM22 6h2v2h-2zM6 12h20v6H6zM22 14h2v2h-2zM6 20h20v6H6zM22 22h2v2h-2z" />
  </svg>
)

export function Wordmark({ to = '/', size = 24 }: { to?: string; size?: number }) {
  return (
    <Link to={to} className="wordmark" aria-label="LB Lab, início">
      <Logo size={size} /> LB Lab
    </Link>
  )
}

// Replica = one gray step + its letter. Never color alone.
export const Rid = ({ id }: { id: string }) => (
  <span className="rid" aria-hidden style={{ background: nodeColor(id) }}>{id}</span>
)
