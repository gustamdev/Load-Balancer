# LB Lab frontend

React 19 + Vite + TypeScript, plain CSS with CSS variables. API shapes: `docs/api/contract.md`. Visual rules: `docs/design/redesign-spec.md`.

## Run

```bash
cd frontend
npm ci           # exact versions from package-lock.json (all deps pinned, no ^)
npm run dev      # http://localhost:5173, proxies /api and /lb to http://127.0.0.1:8000
npm run build    # tsc --noEmit + vite build
npm run check    # self-check of lib/stats.ts and lib/color.ts (node, no framework)
```

The backend (`./start.sh` at the repo root) must run for live data. Without it every page shows an error state instead of breaking.

## Stack

`react`, `react-dom`, `react-router-dom`, `recharts` (admin charts), `@fontsource/archivo`. No UI kit, no 3D, no image assets besides the logo.
`frontend/.npmrc` sets `min-release-age=7`: a re-lock only picks versions older than 7 days.

## Routes

| Route | File | Notes |
|---|---|---|
| `/` | `src/pages/Store.tsx` | Shop: search, categories, product grid (type only), product drawer, cart, fake checkout |
| `/admin` | `src/pages/Admin.tsx` | Load balancer panel. Dark by default, orange accent; "Tema escuro" toggle (off = light), saved in `localStorage` key `lb-admin-theme` |
| `/design` | `src/pages/Design.tsx` | Tokens and component gallery, read live from the CSS variables |

Each route is a lazy chunk (`src/main.tsx`).

## Structure

```
public/favicon.svg         logo (same artwork as docs/assets/logo.svg)
src/
  main.tsx                 router, fonts, global CSS
  lib/                     types.ts (contract), api.ts, usePoll.ts, stats.ts, color.ts, useReducedMotion.ts
  components/ui.tsx        Button, Badge, Stat, Toggle, Field, ErrorState, EmptyState, Logo, Wordmark, Rid
  components/admin/        Nodes, Flow (SVG), Charts (recharts), Traces + Users, LoadTest, colors.ts
  styles/tokens.css        design tokens of the shop and /design (monochrome)
  styles/base.css          reset + shared component classes
  styles/store.css, admin.css (also holds the admin-only tokens), design.css
```

## Design tokens

`src/styles/tokens.css` is the monochrome set for the shop and `/design`; `.theme-dark` only overrides values. The admin panel has its own look: `admin.css` redefines the tokens under `.admin` and `.admin.theme-dark` (dark `#0b0d10`, orange `#ff4400` accent, pill toggles, soft shadows), so nothing leaks into the shop.

- Color: `--c-bg`, `--c-surface`, `--c-surface-2`, `--c-fg`, `--c-fg-muted`, `--c-border` (decoration), `--c-border-strong` (control edges), `--c-inverse-*`, `--c-focus`, `--c-ok/warn/err`, `--c-node-a/b/c` + `--c-on-node`.
- Type: Archivo 400/500/700/800. Headings 800, uppercase, `--tr-head`; micro labels `--tr-label` (0.18em); `--tr-chip` for badges.
- Spacing: 4 px scale `--s-1..9`. Radius `--r-0..2` (square by default, 4 px at most). No shadow, no gradient.
- Motion: `--d-fast/base/slow`, `--ease`. Under `prefers-reduced-motion` the durations are 0 and the flow dots are skipped.
- Shop: no color, only grays; health color exists only in the admin, always with a text label. Replicas A, B, C are a letter chip (`Rid`): gray in `/design`, blue, amber and purple in the admin. Never color alone.

## How the panel reads the LB

`Admin.tsx` polls once per second (switch "Atualização ao vivo" pauses it):
`GET /lb/state`, `/lb/timeseries`, `/lb/traces?limit=300`, `/lb/events?limit=50`, in parallel.

- KPIs: `state.totals`; p95 is the newest timeseries point with traffic.
- Nodes: `state.backends`. Weight slider -> `PATCH /lb/backends/{id}`. Toggle -> `PATCH {enabled}`. Fault buttons -> `POST /lb/backends/{id}/fault`.
- Strategy cards -> `PUT /lb/strategy`.
- Flow: each new trace id since the last poll spawns one square per attempt (red = failed attempt, then the retry square). Edge width = share of traffic in the last 10 timeseries points.
- Traces: filter by backend and status; click a row for the span waterfall and attempts.
- Users: traces grouped by the `client` field (the simulator puts `X-Client-Id` there). "Fixo = sim" means all of that client's requests went to one replica, which is what `ip_hash` should produce.
- Scenarios -> `POST /lb/scenarios/{name}`; load test -> `POST /lb/simulate`, then `GET /lb/simulate/{id}` every 500 ms.
- Reset -> `POST /lb/reset` (two clicks: the first arms the button for 4 s).

Body-less admin POSTs send `{}` with `Content-Type: application/json` (the backend requires it).

## Shop notes

- The shop reads like an ordinary online shop: no word about replicas, load or balancing, and no link to `/admin` or `/design` (type the URL). Errors show one neutral text.
- Parts: promo strip, header (text wordmark, search, bag, category nav), text hero, grid with sort, product drawer, cart drawer, fake delivery form, footer.
- Sizes are a client-side demo: the API has no size field. Checkout sends `id` and `qty` only; the delivery form fields stay in the component and are never sent or stored.
- Product color appears only as text (names derived from the product hex in `lib/color.ts`).
- Drawers are native `<dialog>`: focus trap and Esc come from the browser.
