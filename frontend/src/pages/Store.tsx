import { useCallback, useEffect, useRef, useState, type FormEvent, type MouseEvent, type SyntheticEvent } from 'react'
import { api } from '../lib/api'
import type { Product } from '../lib/types'
import { colorName } from '../lib/color'
import { useReducedMotion } from '../lib/useReducedMotion'
import { Arrow, Button, ErrorState, Field } from '../components/ui'
import '../styles/store.css'

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
const itens = (n: number) => `${n} ${n === 1 ? 'item' : 'itens'}`

const CATEGORY: Record<string, string> = {
  running: 'Corrida', basketball: 'Basquete', trail: 'Trilha', lifestyle: 'Casual', apparel: 'Roupas',
}
const catLabel = (c: string) => CATEGORY[c] ?? c
const isApparel = (p: Product) => p.category === 'apparel'

// Demo only: the API has no size field, so sizes are a client-side choice.
const SIZES = { shoe: ['38', '39', '40', '41', '42', '43', '44'], apparel: ['P', 'M', 'G', 'GG'] }
const sizesOf = (p: Product) => (isApparel(p) ? SIZES.apparel : SIZES.shoe)
const sizeRange = (p: Product) => { const s = sizesOf(p); return `${s[0]} a ${s[s.length - 1]}` }

// Color names only: the shop is pure gray, color lives in the text.
const colorsText = (p: Product) => [...new Set([colorName(p.color), colorName(p.accent)])].join(' e ')

// Same text for every failure: the shop never shows technical messages.
const SHOP_ERROR = new Error('Não conseguimos carregar agora. Tente de novo em instantes.')

const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
const SORTS = {
  default: { label: 'Destaques', cmp: () => 0 },
  asc: { label: 'Menor preço', cmp: (a: Product, b: Product) => a.price - b.price },
  desc: { label: 'Maior preço', cmp: (a: Product, b: Product) => b.price - a.price },
}
type SortKey = keyof typeof SORTS
// One cap for "+", "add" and checkout: stock, and 99 per product (the API limit).
const capOf = (p?: Product) => Math.min(p?.stock ?? 99, 99)
const toProducts = () => document.getElementById('products')?.scrollIntoView()

function ProductCard({ p, onOpen }: { p: Product; onOpen: () => void }) {
  const low = p.stock > 0 && p.stock <= 5
  return (
    <article className="pcard">
      <div className="pcard__top">
        <span className="eyebrow">{catLabel(p.category)}</span>
        {p.stock === 0 ? <span className="sbadge">Esgotado</span> : low && <span className="sbadge">Últimas {p.stock}</span>}
      </div>
      <h3 className="pcard__name">{p.name}</h3>
      <div className="pcard__foot">
        <span className="pcard__meta">
          <span>{colorsText(p)}</span>
          <span>Tam. {sizeRange(p)}</span>
        </span>
        <span className="pcard__price num">{brl.format(p.price)}</span>
      </div>
      <button type="button" className="pcard__hit" onClick={onOpen}
        aria-label={`Ver ${p.name}, ${brl.format(p.price)}, cores ${colorsText(p)}, tamanhos ${sizeRange(p)}`} />
    </article>
  )
}

function Skeletons() {
  return (
    <div className="grid" aria-hidden>
      {Array.from({ length: 6 }, (_, i) => <div key={i} className="skel" />)}
    </div>
  )
}

// Native <dialog> with an animated close: Esc, backdrop click and the X all go through close().
function useSheet(onClose: () => void) {
  const ref = useRef<HTMLDialogElement>(null)
  const reduced = useReducedMotion()
  useEffect(() => { ref.current?.showModal() }, [])
  const close = () => {
    const d = ref.current
    if (!d || d.classList.contains('is-closing')) return
    if (reduced) { d.close(); return }
    d.classList.add('is-closing')
    const done = () => d.close() // no-op if already closed
    d.addEventListener('animationend', (e) => { if (e.target === d) done() })
    setTimeout(done, 400) // fallback: animationend never fires in throttled tabs
  }
  const props = {
    ref, onClose,
    onCancel: (e: SyntheticEvent<HTMLDialogElement>) => { e.preventDefault(); close() },
    onClick: (e: MouseEvent<HTMLDialogElement>) => { if (e.target === e.currentTarget) close() },
  }
  return [props, close] as const
}

const CloseX = ({ onClick }: { onClick: () => void }) => (
  <button type="button" className="sheet__close" aria-label="Fechar" onClick={onClick}>
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden><path d="M4 4l12 12M16 4L4 16" /></svg>
  </button>
)

type Line = { id: string; size: string; qty: number }
type Cart = Record<string, Line> // key: `${id}|${size}`

function ProductSheet({ product, inBag, onClose, onAdd }: { product: Product; inBag: number; onClose: () => void; onAdd: (id: string, size: string) => void }) {
  const [sheet, close] = useSheet(onClose)
  const [detail, setDetail] = useState<Product>(product)
  const [pending, setPending] = useState(true)
  const [error, setError] = useState(false)
  const [size, setSize] = useState<string | null>(null)

  useEffect(() => {
    api<Product>(`/api/products/${encodeURIComponent(product.id)}`).then(setDetail, () => setError(true)).finally(() => setPending(false))
  }, [product.id])

  return (
    <dialog {...sheet} className="sheet sheet--product" aria-labelledby="sheet-title">
      <div className="sheet__info">
        <CloseX onClick={close} />
        {pending && <span className="sheet__bar" aria-hidden />}
        <div className="sheet__head">
          <p className="eyebrow">{catLabel(detail.category)}</p>
          <h2 id="sheet-title" className="sheet__title">{detail.name}</h2>
          <p className="sheet__price num">{brl.format(detail.price)}</p>
          <p className="sheet__colors">Cores: {colorsText(detail)}</p>
        </div>
        <div className="opt">
          <span className="opt__label" id="size-label">Tamanho</span>
          <div className="chips" role="group" aria-labelledby="size-label">
            {sizesOf(detail).map((s) => (
              <button key={s} type="button" className="chip chip--size" aria-pressed={size === s} onClick={() => setSize(s)}>{s}</button>
            ))}
          </div>
        </div>
        {error && <ErrorState error={SHOP_ERROR} title="Sem resposta da loja" />}
        <p className="muted sheet__stock">{detail.stock > 0 ? `${detail.stock} em estoque` : 'Sem estoque no momento'}</p>
        <div className="sheet__action">
          {detail.stock > 0 ? (
            <Button block arrow disabled={!size || inBag >= capOf(detail)} onClick={() => { onAdd(detail.id, size!); close() }}>Adicionar à sacola</Button>
          ) : <Button block disabled>Esgotado</Button>}
          {detail.stock > 0 && inBag >= capOf(detail) ? <p className="muted sheet__help">Máximo disponível na sacola</p>
            : detail.stock > 0 && !size && <p className="muted sheet__help">Escolha um tamanho</p>}
        </div>
        <details className="acc">
          <summary>Detalhes</summary>
          <p className="muted">Produto de demonstração. Frete grátis e troca em até 30 dias.</p>
        </details>
      </div>
    </dialog>
  )
}

type Done = { id: string; total: number; email: string }

// Delivery form is a demo: the fields stay in this component and are never sent or stored.
function CartSheet({ cart, products, onClose, setQty, onDone, onBrowse }: {
  cart: Cart; products: Product[]; onClose: () => void; setQty: (key: string, q: number) => void; onDone: () => void; onBrowse: () => void
}) {
  const [sheet, close] = useSheet(onClose)
  const [step, setStep] = useState<'cart' | 'delivery'>('cart')
  const [busy, setBusy] = useState(false)
  const [order, setOrder] = useState<Done | null>(null)
  const [failed, setFailed] = useState(false)
  // Step change unmounts the clicked button: move focus to the title so the new step is announced.
  const title = useRef<HTMLHeadingElement>(null)
  const view = order ? 'done' : step
  const lastView = useRef(view) // on open, showModal sets the focus; only react to a change
  useEffect(() => { if (lastView.current !== view) { lastView.current = view; title.current?.focus() } }, [view])

  const lines = Object.entries(cart).map(([key, l]) => ({ key, ...l, p: products.find((x) => x.id === l.id) }))
  const count = lines.reduce((s, l) => s + l.qty, 0)
  const used = (id: string) => lines.filter((l) => l.id === id).reduce((s, l) => s + l.qty, 0)
  // Removing a line unmounts its button: park focus on the close button first so it never falls to <body>.
  const change = (key: string, q: number) => {
    if (q <= 0) sheet.ref.current?.querySelector<HTMLElement>('.sheet__close')?.focus()
    setQty(key, q)
  }
  const total = lines.reduce((s, l) => s + (l.p?.price ?? 0) * l.qty, 0)

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const email = String(new FormData(e.currentTarget).get('email') ?? '')
    setBusy(true); setFailed(false)
    const qty: Record<string, number> = {}
    for (const l of lines) qty[l.id] = (qty[l.id] ?? 0) + l.qty
    try {
      const r = await api<{ order_id: string; total: number }>('/api/cart/checkout', 'POST',
        { items: Object.entries(qty).map(([id, q]) => ({ id, qty: q })) })
      setOrder({ id: r.order_id, total: r.total, email }); onDone()
    } catch { setFailed(true) } finally { setBusy(false) }
  }

  return (
    <dialog {...sheet} className="sheet sheet--cart" aria-labelledby="cart-title">
      <header className="cart__head">
        <h2 id="cart-title" className="sheet__title" ref={title} tabIndex={-1}>
          {step === 'delivery' && !order ? 'Entrega' : 'Sacola'} {!order && count > 0 && <small className="muted">({itens(count)})</small>}
        </h2>
        <CloseX onClick={close} />
      </header>
      {order ? (
        <div className="cart__done" role="status">
          <span className="check" aria-hidden>
            <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M4 10.5l4 4 8-9" /></svg>
          </span>
          <h3>Pedido confirmado</h3>
          <span className="mono">{order.id}</span>
          <span className="num">Total {brl.format(order.total)}</span>
          <span className="muted">Enviaremos a confirmação para {order.email}.</span>
          <button type="button" className="tlink" onClick={close}>Continuar comprando</button>
        </div>
      ) : lines.length === 0 ? (
        <div className="cart__empty">
          <h3>Sua sacola está vazia</h3>
          <p className="muted">Escolha um produto na vitrine.</p>
          <Button variant="ghost" onClick={() => { close(); onBrowse() }}>Ver produtos</Button>
        </div>
      ) : (
        <>
          <ul className="cart">
            {lines.map(({ key, p, id, size, qty }) => (
              <li key={key} className="cart__line">
                <div className="cart__info">
                  <strong>{p?.name ?? id}</strong>
                  <span className="muted">Tam. {size}</span>
                  {step === 'cart' ? (
                    <span className="cart__qty">
                      <span className="stepper">
                        <button type="button" aria-label={`Diminuir ${p?.name ?? id}`} onClick={() => change(key, qty - 1)}>−</button>
                        <span className="num" aria-label="quantidade">{qty}</span>
                        <button type="button" aria-label={`Aumentar ${p?.name ?? id}`} disabled={used(id) >= capOf(p)} onClick={() => change(key, qty + 1)}>+</button>
                      </span>
                      <button type="button" className="tlink" aria-label={`Remover ${p?.name ?? id}`} onClick={() => change(key, 0)}>Remover</button>
                      {used(id) >= capOf(p) && <span className="muted cart__max">Máximo disponível</span>}
                    </span>
                  ) : <span className="muted">Qtd. {qty}</span>}
                </div>
                <strong className="num">{brl.format((p?.price ?? 0) * qty)}</strong>
              </li>
            ))}
          </ul>
          <dl className="summary num">
            <div><dt>Subtotal</dt><dd>{brl.format(total)}</dd></div>
            <div><dt>Frete</dt><dd>Grátis</dd></div>
            <div className="summary__total"><dt>Total</dt><dd>{brl.format(total)}</dd></div>
          </dl>
          {step === 'cart' ? (
            <div className="sheet__action">
              <Button block arrow onClick={() => setStep('delivery')}>Continuar</Button>
            </div>
          ) : (
            <form className="checkout" onSubmit={submit}>
              <Field label="Nome completo" name="name" autoComplete="name" required />
              <Field label="E-mail" name="email" type="email" autoComplete="email" required />
              <Field label="Endereço" name="address" autoComplete="street-address" required />
              <div className="checkout__row">
                <Field label="Cidade" name="city" autoComplete="address-level2" required />
                <Field label="CEP" name="zip" inputMode="numeric" autoComplete="postal-code" pattern="[0-9]{5}-?[0-9]{3}" title="8 dígitos, ex.: 01310-100" required />
              </div>
              <p className="muted checkout__note">Pedido de demonstração: sem pagamento, e os dados acima não são enviados nem guardados.</p>
              {failed && (
                <div className="state state--err" role="alert">
                  <strong>Pedido não enviado</strong>
                  <span>Nada foi cobrado. Tente de novo.</span>
                </div>
              )}
              <div className="sheet__action">
                <Button type="submit" block arrow busy={busy} disabled={busy}>Confirmar pedido</Button>
                <button type="button" className="tlink" onClick={() => setStep('cart')}>Voltar à sacola</button>
              </div>
            </form>
          )}
        </>
      )}
    </dialog>
  )
}

function Header({ count, onBag, query, onQuery, cat, onCat }: {
  count: number; onBag: () => void; query: string; onQuery: (q: string) => void; cat: string; onCat: (c: string) => void
}) {
  return (
    <header className="topbar">
      <a className="topbar__brand" href="/" onClick={(e) => { e.preventDefault(); window.scrollTo(0, 0) }}>Loja de esporte</a>
      <form className="topbar__search" role="search" onSubmit={(e) => { e.preventDefault(); toProducts() }}>
        <label className="sr-only" htmlFor="q">Buscar produtos</label>
        <input id="q" className="input" type="search" placeholder="Buscar produtos" value={query} onChange={(e) => onQuery(e.target.value)} />
      </form>
      <button type="button" className="bag" onClick={onBag} aria-label={`Sacola, ${itens(count)}`}>
        <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden>
          <path d="M3.5 6.5h13l-1 11h-11zM7 6.5V5a3 3 0 016 0v1.5" />
        </svg>
        <span className="bag__label">Sacola</span>
        {count > 0 && <span className="bag__count num">{count}</span>}
      </button>
      <nav className="topbar__nav" aria-label="Categorias">
        {['all', ...Object.keys(CATEGORY)].map((c) => (
          <button key={c} type="button" aria-pressed={cat === c} onClick={() => { onCat(c); toProducts() }}
            onFocus={(e) => e.currentTarget.scrollIntoView({ block: 'nearest', inline: 'nearest' })}>
            {c === 'all' ? 'Todos' : catLabel(c)}
          </button>
        ))}
      </nav>
    </header>
  )
}

function Footer() {
  return (
    <footer className="footer">
      <div className="footer__cols">
        <div><strong>Loja de esporte</strong><span className="muted">Calçados e roupas esportivas.</span></div>
        <div><strong>Ajuda</strong><span>Entrega e prazos</span><span>Trocas e devoluções</span><span>Perguntas frequentes</span></div>
        <div><strong>Institucional</strong><span>Sobre nós</span><span>Contato</span><span>Política de privacidade</span></div>
      </div>
      <p className="muted footer__fine">Loja fictícia, criada para demonstração. Nenhuma compra é real.</p>
    </footer>
  )
}

export default function Store() {
  const [products, setProducts] = useState<Product[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [open, setOpen] = useState<Product | null>(null)
  const [cartOpen, setCartOpen] = useState(false)
  const [cart, setCart] = useState<Cart>({})
  const [cat, setCat] = useState('all')
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<SortKey>('default')

  useEffect(() => { document.title = 'Loja de esporte' }, [])

  const fetchProducts = useCallback(() => {
    setFailed(false); setProducts(null)
    api<{ items: Product[] }>('/api/products').then((r) => setProducts(r.items), () => setFailed(true))
  }, [])
  useEffect(fetchProducts, [fetchProducts])

  const add = (id: string, size: string) => setCart((c) => {
    const key = `${id}|${size}`
    const inBag = Object.values(c).filter((l) => l.id === id).reduce((s, l) => s + l.qty, 0)
    if (inBag >= capOf(products?.find((p) => p.id === id))) return c
    return { ...c, [key]: { id, size, qty: (c[key]?.qty ?? 0) + 1 } }
  })
  const setQty = (key: string, q: number) => setCart((c) => {
    const n = { ...c }
    if (q <= 0) delete n[key]; else n[key] = { ...n[key], qty: q }
    return n
  })
  const count = Object.values(cart).reduce((a, l) => a + l.qty, 0)
  const q = plain(query.trim())
  const shown = (products?.filter((p) => (cat === 'all' || p.category === cat) && (!q || plain(`${p.name} ${catLabel(p.category)}`).includes(q))) ?? [])
    .sort(SORTS[sort].cmp)

  return (
    <div className="store">
      <p className="promo">Loja de demonstração · Frete grátis em todos os pedidos</p>
      <Header count={count} onBag={() => setCartOpen(true)} query={query} onQuery={setQuery} cat={cat} onCat={setCat} />

      <section className="hero" aria-labelledby="hero-title">
        <div className="hero__copy">
          <p className="eyebrow">Calçados e roupas esportivas</p>
          <h1 id="hero-title" className="hero__title">Treine<br />do seu jeito.</h1>
          <p className="hero__lead">Tênis de corrida, basquete, trilha e casual, mais camisetas e shorts técnicos.</p>
          <div className="hero__cta"><a className="btn" href="#products">Ver produtos <Arrow /></a></div>
        </div>
      </section>

      <section id="products" className="catalog" aria-labelledby="cat-title">
        <div className="catalog__head">
          <h2 id="cat-title">{cat === 'all' ? 'Vitrine' : catLabel(cat)}</h2>
          {products && <span className="muted catalog__count">{shown.length} {shown.length === 1 ? 'produto' : 'produtos'}</span>}
          {products && products.length > 0 && (
            <label className="catalog__sort"><span>Ordenar</span>
              <select className="input" value={sort} onChange={(e) => setSort(e.target.value as SortKey)}>
                {(Object.keys(SORTS) as SortKey[]).map((k) => <option key={k} value={k}>{SORTS[k].label}</option>)}
              </select>
            </label>
          )}
        </div>
        {failed ? <div className="catalog__pad"><ErrorState error={SHOP_ERROR} onRetry={fetchProducts} title="Sem resposta da loja" /></div>
          : !products ? <><span className="sr-only" role="status">Carregando produtos</span><Skeletons /></>
          : shown.length === 0 ? (
            <div className="state catalog__pad">
              <strong>Nenhum produto encontrado.</strong>
              <button type="button" className="tlink" onClick={() => { setCat('all'); setQuery('') }}>Ver todos</button>
            </div>
          ) : (
            <div className="grid">
              {shown.map((p) => <ProductCard key={p.id} p={p} onOpen={() => setOpen(p)} />)}
            </div>
          )}
      </section>

      <Footer />

      {open && <ProductSheet product={open} inBag={Object.values(cart).filter((l) => l.id === open.id).reduce((s, l) => s + l.qty, 0)} onClose={() => setOpen(null)} onAdd={add} />}
      {cartOpen && (
        <CartSheet cart={cart} products={products ?? []} onClose={() => setCartOpen(false)} setQty={setQty}
          onDone={() => setCart({})} onBrowse={toProducts} />
      )}
    </div>
  )
}
