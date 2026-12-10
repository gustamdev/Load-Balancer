# LB Lab redesign spec

Two looks. The shop (`/`) and `/design` use a monochrome editorial identity (black, white, grays, Archivo). The admin panel (`/admin`) keeps its own dark ops look with an orange accent; its tokens live in `admin.css` and never reach the shop.
Scope: `frontend/src/styles/*.css`, `pages/*`, `components/*`, `index.html`. No backend change.
Platform name: **LB Lab**. The demo shop has no brand name: it is a plain fictional shop of sports shoes and clothes. In-product copy stays pt-BR.

## 0. Rules

- Shop and `/design`: black, white, grays. One flat action color: `--c-fg` (near black; near white in dark). No gradient, shadow, illustration, 3D or drawn product image. The shop is pure gray; product colors are names in text.
- Archivo only. Shop headings 800, uppercase, tight tracking. Micro labels 12 px, 700, uppercase. Radius 0 to 4 px, square by default.
- Admin: dark by default, orange `#ff4400` accent (focus, live dot, active nav and selected marks), rounded toggles and dots, soft shadows, replicas in blue, amber and purple. Section 3.5 lists it.
- Replicas A, B, C always show the letter in a chip (`Rid`), so color is never the only cue. The chip color comes from `--c-node-*`: gray in `:root` (`/design`), blue, amber, purple in `.admin`.

## 1. Tokens

Values in `src/styles/tokens.css` (shop and `/design`). Ratios in section 4. The admin overrides these inside `.admin` and `.admin.theme-dark` (3.5).

| Token | Light | Dark |
|---|---|---|
| `--c-bg` | `#ffffff` | `#0a0a0a` |
| `--c-surface` | `#f5f5f5` | `#141414` |
| `--c-surface-2` | `#ebebeb` | `#1f1f1f` |
| `--c-fg` | `#0a0a0a` | `#f5f5f5` |
| `--c-fg-muted` | `#666666` | `#a3a3a3` |
| `--c-border` | `#e0e0e0` | `#2e2e2e` |
| `--c-border-strong` | `#8c8c8c` | `#6e6e6e` |
| `--c-inverse-bg` / `-fg` | `#141414` / `#ffffff` | `#f5f5f5` / `#0a0a0a` |
| `--c-focus` | `#0a0a0a` | `#f5f5f5` |
| `--c-ok` | `#2d6a4f` | `#7bc99a` |
| `--c-warn` | `#8a5a00` | `#d9a441` |
| `--c-err` | `#a3262a` | `#e88080` |
| `--c-node-a` | `#0a0a0a` | `#f5f5f5` |
| `--c-node-b` | `#4a4a4a` | `#b0b0b0` |
| `--c-node-c` | `#767676` | `#7a7a7a` |
| `--c-on-node` | `#ffffff` | `#0a0a0a` |
| `--c-btn-hover` | `#2a2a2a` | `#d9d9d9` |

Type tokens: `--tr-head -0.03em`, `--tr-hero -0.045em`, `--tr-label 0.18em`, `--lh-tight 0.92`, `--tr-chip 0.1em` (badge, stock badge). Small uppercase 800 text where words would merge (`.topbar__brand`, `.pcard__name`) adds `word-spacing:.12em`.

`tokens.css` has no accent, shadow or pill tokens; the admin defines its own in `.admin`. `.btn[aria-busy]::after` takes `currentColor`. `::selection` is `rgb(10 10 10 / .15)`; `.theme-dark ::selection` is `rgb(245 245 245 / .25)`.

## 2. Logo

`docs/assets/logo.svg`: a server. Dark square `#141414`, 1 px inner border `#3d3d3d`, three white rack slabs (20 x 6) at y 4, 12, 20, each with a 2 x 2 status square cut out on the right. All coordinates are even, so at 16 px the slabs are 3 px with 1 px gaps and the status square is 1 px: no blur. The stack sits 1 px (at 16 px) above center on purpose, to keep the gaps crisp.

Same file as `frontend/public/favicon.svg`. `index.html`: `<title>Loja de esporte</title>` and `<link rel="icon" type="image/svg+xml" href="/favicon.svg">`.

React, in `ui.tsx`. Colors are fixed artwork, not theme tokens:
```tsx
export const Logo = ({ size = 24 }: { size?: number }) => (
  <svg className="logo" width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden>
    <rect width="32" height="32" fill="#141414" /><rect x=".5" y=".5" width="31" height="31" stroke="#3d3d3d" />
    <path fill="#fff" fillRule="evenodd" d="M6 4h20v6H6zM22 6h2v2h-2zM6 12h20v6H6zM22 14h2v2h-2zM6 20h20v6H6zM22 22h2v2h-2z" />
  </svg>)
```
The shop does not use the logo or `Wordmark` (see 3.1); they belong to the admin sidebar, `/design` and the favicon. `Wordmark` = `<Link className="wordmark" aria-label="LB Lab, início"><Logo size={size} /> LB Lab</Link>`; CSS `.wordmark{font-weight:800;letter-spacing:var(--tr-head);text-transform:uppercase;font-size:1.125rem}`. `Rid` chip: `<span className="rid" aria-hidden style={{ background: nodeColor(id) }}>{id}</span>`; `.rid{display:inline-grid;place-items:center;width:18px;height:18px;border-radius:var(--r-1);font:800 11px/1 var(--f-body);color:var(--c-on-node)}`.

## 3. Surfaces

**3.1 Shop: a plain online shop, no hint of the platform** (`Store.tsx`, `store.css`)
- No word or link about replicas, load, balancer, LB, "served by", `/admin` or `/design` anywhere in the shop (copy, aria labels, titles, errors). Shop errors use one neutral text. Admin stays reachable by typing the URL. The shop sets `document.title` to `Loja de esporte`. Shop traffic still uses the same `/api` routes.
- Promo strip: inverse bar, text only (`Loja de demonstração · Frete grátis em todos os pedidos`). The only shipping claim outside the cart and drawer.
- Header: text wordmark `Loja de esporte` (800, uppercase, `--tr-head`, 1.125rem; not the server logo), centered search field (filters name and category, accent-insensitive), bag button with count. Second row: category nav (`Todos`, `Corrida`, `Basquete`, `Trilha`, `Casual`, `Roupas`), active item has a 2 px underline (`aria-pressed`). Sticky from 768 px; static below. Nav buttons draw the focus ring inside (`outline-offset:-4px`), since the nav clips overflow. At 375 px: brand and bag, search, then the nav strip (no visible scrollbar).
- Hero: text only. Eyebrow `Calçados e roupas esportivas`, title `Treine do seu jeito.`, lead (what the shop sells, no claims), one `Ver produtos` button. One column, copy `max-width:880px`, lead `44ch`. `padding:var(--s-8) max(var(--s-4),var(--page-x))`; mobile `var(--s-7) var(--s-4) var(--s-6)`.
- Catalog head: title (`Vitrine` or the category), product count, `Ordenar` select (`Destaques`, `Menor preço`, `Maior preço`, 44 px high). Empty result: `Nenhum produto encontrado.` + `Ver todos`.
- Footer: three text columns (shop name; `Ajuda`: entrega, trocas, perguntas; `Institucional`: sobre nós, contato, privacidade; plain muted text, not links) and `Loja fictícia, criada para demonstração. Nenhuma compra é real.` (`--fs-sm`, `--c-fg`). `.store` is a flex column and the footer has `margin-top:auto`, so it sits at the bottom on tall screens.

**3.2 Product tile, no image**
- `article.pcard` > `.pcard__top` (`min-height:24px`; `.eyebrow` category + `.sbadge` `Esgotado` or `Últimas 3`), `h3.pcard__name`, `.pcard__foot` (color names and `Tam. 38 a 44` as text, then price). Pure gray: color appears only as names. `.pcard__hit` aria-label: name, price, colors, sizes.
- `.grid` is a hairline grid made of cell borders (not a gap over a gray background, which paints empty cells): 3 columns from 768 px (six products fill two rows), 2 below. `.pcard{min-height:220px;padding:var(--s-4)}` (200 px below 768 px); hover and keyboard focus invert (`--c-fg` / `--c-bg`, focus adds `outline:2px solid var(--c-bg);outline-offset:-6px`). Below 768 px the foot stacks (meta above price).
- Loading: 6 empty `.skel` cells (two full rows), `pulse` animation, none under reduced motion.

**3.3 Product drawer**: right drawer, `width:min(480px,100vw)`, native `<dialog>`. Order: eyebrow category, title (`--fs-2xl`), price, `Cores: preta e branca` (text), size chips (`--c-border-strong`), stock, `Adicionar à sacola` (disabled until a size is chosen, help `Escolha um tamanho`), `Detalhes` (`Produto de demonstração. Frete grátis e troca em até 30 dias.`). Sold out: disabled `Esgotado`. 2 px loading bar (`--c-fg`).

**3.4 Cart and checkout** (one drawer, native `<dialog>`):
- Step 1 `Sacola`: lines (name, `Tam. 42`, stepper, line total), subtotal, `Frete` `Grátis`, total, `Continuar`. Stepper buttons and text links (`Remover`) are 44 px targets. Empty state with `Ver produtos`.
- Step 2 `Entrega`: read-only lines, same totals, fake form: `Nome completo`, `E-mail`, `Endereço`, `Cidade`, `CEP` (8 digits), no payment fields. The note says the order is a demo and the data is neither sent nor stored; the fields stay in component state. `Confirmar pedido` posts only `{items:[{id,qty}]}` to `/api/cart/checkout`. `Voltar à sacola` returns to step 1. On each step change and on the done view, focus moves to the `#cart-title` heading (`tabIndex={-1}`).
- Done: check mark, `Pedido confirmado`, order id, total, `Enviaremos a confirmação para <e-mail>.`, `Continuar comprando`. Failure: `Pedido não enviado. Nada foi cobrado. Tente de novo.`
- `.stepper{border-color:var(--c-border-strong)}`, `.check{border-radius:0;border:1.5px solid var(--c-fg);color:var(--c-fg)}`. On mobile the sticky action bar spans the form width (no negative margin).


**3.5 Admin: the old dark ops look** (`Admin.tsx`, `admin.css`, `components/admin/*`)
- Tokens: the top of `admin.css` sets `.admin` (light) and `.admin.theme-dark` (dark). Light: `--c-surface #f0f1f2`, `--c-surface-2 #e4e6e8`, `--c-fg-muted #6b6b6b`, `--c-border #d4d6d9`, `--c-accent`/`--c-focus #ff4400`, `--c-ok #0f7b3d`, `--c-warn #a15c00`, `--c-err #c4141c`, nodes `#1d4ed8 #b45309 #7e22ce` with white letters. Dark: `--c-bg #0b0d10`, `--c-surface #14171c`, `--c-surface-2 #1d2128`, `--c-fg #eef0f3`, `--c-fg-muted #9aa3ae`, `--c-border #2a2f38`, `--c-ok #3ccf7a`, `--c-warn #f0b429`, `--c-err #ff5d5d`, nodes `#5b8cff #ffb547 #c084fc` with black letters. Also `--r-pill`, `--sh-1..3`, `--tr-head 0.06em`, `--tr-label 0.08em`, `--lh-tight 1.04`, and `--c-border-strong` equal to `--c-border`.
- Theme: dark by default, `localStorage.getItem('lb-admin-theme') !== 'light'`; the `Tema escuro` toggle stays and saves the key.
- `admin.css` also restores, scoped under `.admin`: orange `::selection`, red-filled `.btn--danger`, orange busy bar, round `.dot` and `.live` (orange pulse dot in the header badge), pill toggle with green on-state, `.stat__value` without tracking, selected table row with an orange left bar.
- Kept from the redesign: server logo in the sidebar (`<Wordmark size={18} />` + `<small>Painel</small>`), `document.title = 'LB Lab · Painel'`, scroll-position scrollspy, one `Rid` chip per replica (colored, letter inside), order A, B, C in the load-test bar, no dead code.
- Look: active nav `inset 2px 0 0 var(--c-accent)` (mobile `inset 0 -2px 0`, with the `mask-image` fade); notice is colored text (`--c-ok` or `--c-err`); KPI cards are `--c-surface` with a 1 px border and `--r-2`; `.strategy:has(input:checked)` and `.scenario[aria-current]` use `inset 0 2px 0 var(--c-accent)`; `.retry` is `--c-err`; `.applied` is `--c-ok`; `progress` accent is `--c-ok`.

**3.6 Admin charts and replicas**
- `Charts.tsx`: areas `stroke`/`fill` `nodeColor(id)`, `fillOpacity={0.5}`; errors bar `var(--c-err)`; tooltip `--c-surface-2` with a `--c-border` edge; a `.legend` with `<Rid id /> Réplica A` per id sits under the first caption.
- `Flow.tsx`: circles (`r=5`) for dots and `rx={4}` on boxes; off node edge `--c-border`, dashed.
- `Nodes.tsx`: `borderTop: 2px solid nodeColor(id)` and `<h3><Rid id={b.id} /> Réplica {b.id}</h3>`. `Traces.tsx`: `<Rid id>` plus a `sr-only` letter in cells; failed waterfall bar `var(--c-err)`, others `var(--c-fg-muted)`.

**3.7 Tables, toggles, inputs (shop and `/design` defaults)**: `th` follows `--tr-label`; selected row `inset 2px 0 0 var(--c-fg)`; `.toggle button{border-radius:0;border:1px solid var(--c-border-strong)}`, on state `--c-fg`, thumb `var(--c-bg)`. `.input`, `.chip`, `.stepper` borders use `--c-border-strong`. The admin overrides these in 3.5.

**3.8 /design page** (monochrome tokens, as in section 1)
- `COLORS` lists the section 1 tokens, including `--c-border-strong`, `--c-inverse-fg`, `--c-on-node`; no accent or shadow. `RADIUS` is `--r-0..2`. Block `Raio`: `Quadrado por padrão, no máximo 4 px. Sem sombra e sem degradê.`
- `Marca`: `Um servidor de três lâminas, cada uma com um quadrado de estado. Sempre sobre o quadrado escuro, nunca recolorido.` Show `Logo` at 16, 24, 48 and `Wordmark` in light and dark.
- `Tipografia`: `Archivo 400, 500, 700 e 800. Títulos em caixa alta, peso 800, espaçamento apertado. Rótulos pequenos em caixa alta, 0,18 em.` Sample text `LB Lab`. Block `Réplicas`: A, B, C chips in both themes + `Um tom de cinza e a letra. Nunca só cor.` (the gray set; the admin shows the same chips in blue, amber and purple).
- Notes: Button `Perigo: contorno grosso, sem cor.`; Table `Linha selecionada ganha barra preta à esquerda.`

## 4. Contrast

WCAG ratios from the section 1 values (shop and `/design`). The admin colors pass `npm run check`; its orange focus ring is 3.45:1 on white and 5.63:1 on the dark background. Each cell: light \| dark.

| Pair | On bg | On surface | On surface-2 |
|---|---|---|---|
| `--c-fg` text | 19.80 \| 18.16 | 18.16 \| 16.90 | 16.61 \| 15.12 |
| `--c-fg-muted` text | 5.74 \| 7.85 | 5.27 \| 7.30 | 4.82 \| 6.53 |
| ok text | 6.39 \| 10.05 | 5.86 \| 9.35 | 5.36 \| 8.37 |
| warn text | 5.93 \| 8.80 | 5.44 \| 8.19 | 4.97 \| 7.33 |
| err text | 7.32 \| 7.38 | 6.72 \| 6.87 | 6.14 \| 6.15 |
| Replica A gray | 19.80 \| 18.16 | 18.16 \| 16.90 | 16.61 \| 15.12 |
| Replica B gray | 8.86 \| 9.13 | 8.13 \| 8.49 | 7.43 \| 7.60 |
| Replica C gray | 4.54 \| 4.61 | 4.17 \| 4.29 | 3.81 \| 3.84 |

Letter in chip (`--c-on-node` on the gray): A 19.80 \| 18.16, B 8.86 \| 9.13, C 4.54 \| 4.61. Step between grays: A to B 2.23 \| 1.99, B to C 1.95 \| 1.98. Gray marks need 3:1 (met); the letter keeps the identity independent of the step.
Others: `--c-border-strong` on bg 3.36 \| 3.88 (on surface 3.08 \| 3.61); focus ring on bg 19.80 \| 18.16, on surface-2 16.61 \| 15.12; button text on hover 14.35 \| 14.03; logo white slab on `#141414` 18.42. `--c-border` (1.32 \| 1.46) is decoration only, never the sole edge of a control.

## 5. Checks

- Scope check: `/` and `/design` read only `tokens.css`; setting `lb-admin-theme` or opening `/admin` never changes them.
- Shop check: `grep -niE "replica|réplica|balanc|load|lb lab|servido|admin|design" frontend/src/pages/Store.tsx frontend/src/styles/store.css` returns nothing.
- `npx tsc --noEmit`, `npm run check` and `npm run build` pass.
