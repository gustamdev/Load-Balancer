import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Badge, Button, EmptyState, ErrorState, Field, Logo, Rid, Stat, Toggle, Wordmark } from '../components/ui'
import '../styles/design.css'

const COLORS = ['--c-bg', '--c-surface', '--c-surface-2', '--c-fg', '--c-fg-muted', '--c-border', '--c-border-strong',
  '--c-inverse-bg', '--c-inverse-fg', '--c-focus', '--c-ok', '--c-warn', '--c-err', '--c-node-a', '--c-node-b', '--c-node-c', '--c-on-node']
const TYPE = ['--fs-2xs', '--fs-xs', '--fs-sm', '--fs-md', '--fs-lg', '--fs-xl', '--fs-2xl']
const WEIGHTS = [400, 500, 700, 800]
const SPACE = ['--s-1', '--s-2', '--s-3', '--s-4', '--s-5', '--s-6', '--s-7', '--s-8', '--s-9']
const RADIUS = ['--r-0', '--r-1', '--r-2']
const MOTION = ['--d-fast', '--d-base', '--d-slow']

// Shows the live value of a CSS variable as resolved where it is rendered (light or dark scope).
function Token({ name, children }: { name: string; children?: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const [value, setValue] = useState('')
  useEffect(() => { if (ref.current) setValue(getComputedStyle(ref.current).getPropertyValue(name).trim()) }, [name])
  return (
    <div ref={ref} className="token">
      {children}
      <code>{name}</code>
      <span className="muted mono">{value}</span>
    </div>
  )
}

function Block({ title, note, children }: { title: string; note: string; children: ReactNode }) {
  return (
    <section className="ds-block">
      <h2>{title}</h2>
      <p className="muted">{note}</p>
      {children}
    </section>
  )
}

export default function Design() {
  const [on, setOn] = useState(true)
  useEffect(() => { document.title = 'LB Lab · Design system' }, [])
  return (
    <div className="ds">
      <header className="ds-head">
        <Wordmark />
        <h1>Design system</h1>
        <p className="muted">Os mesmos tokens CSS que a loja e o painel usam (src/styles/tokens.css). Mude um valor lá e esta página, a loja e o painel mudam juntos.</p>
      </header>

      <Block title="Cor" note="Claro na loja; o painel usa a classe .theme-dark, que só troca os valores das mesmas variáveis.">
        <div className="ds-themes">
          {['', 'theme-dark'].map((theme) => (
            <div key={theme} className={`ds-theme ${theme}`}>
              <h3>{theme ? 'Escuro (.theme-dark)' : 'Claro (:root)'}</h3>
              <div className="ds-grid">
                {COLORS.map((c) => <Token key={c} name={c}><span className="swatch-box" style={{ background: `var(${c})` }} /></Token>)}
              </div>
            </div>
          ))}
        </div>
      </Block>

      <Block title="Marca" note="Um servidor de três lâminas, cada uma com um quadrado de estado. Sempre sobre o quadrado escuro, nunca recolorido.">
        <div className="ds-row">
          {[16, 24, 48].map((n) => <Token key={n} name={`Logo ${n}px`}><Logo size={n} /></Token>)}
        </div>
        <div className="ds-themes">
          <div className="ds-theme"><Wordmark /></div>
          <div className="ds-theme theme-dark"><Wordmark /></div>
        </div>
      </Block>

      <Block title="Tipografia" note="Archivo 400, 500, 700 e 800. Títulos em caixa alta, peso 800, espaçamento apertado. Rótulos pequenos em caixa alta, 0,18 em.">
        <p className="ds-hero">LB Lab</p>
        <div className="ds-row">
          {WEIGHTS.map((w) => <span key={w} style={{ fontWeight: w, fontSize: 'var(--fs-lg)' }}>Archivo {w}</span>)}
        </div>
        {TYPE.map((t) => <Token key={t} name={t}><span style={{ fontSize: `var(${t})`, fontWeight: 800, textTransform: 'uppercase', letterSpacing: 'var(--tr-head)' }}>LB Lab</span></Token>)}
      </Block>

      <Block title="Réplicas" note="Um tom de cinza e a letra. Nunca só cor.">
        <div className="ds-themes">
          {['', 'theme-dark'].map((theme) => (
            <div key={theme} className={`ds-theme ${theme}`}>
              <div className="ds-row">{['A', 'B', 'C'].map((id) => <span key={id} className="ds-row"><Rid id={id} /> Réplica {id}</span>)}</div>
            </div>
          ))}
        </div>
      </Block>

      <Block title="Espaço" note="Escala de 4 px. Use só estes passos para padding, gap e margem.">
        {SPACE.map((s) => <Token key={s} name={s}><span className="space-bar" style={{ width: `var(${s})` }} /></Token>)}
      </Block>

      <Block title="Raio" note="Quadrado por padrão, no máximo 4 px. Sem sombra e sem degradê.">
        <div className="ds-row">
          {RADIUS.map((r) => <Token key={r} name={r}><span className="radius-box" style={{ borderRadius: `var(${r})` }} /></Token>)}
        </div>
      </Block>

      <Block title="Movimento" note="Três durações e a curva --ease (começo decidido, final suave). Com prefers-reduced-motion todas viram 0 ms e os pontos do fluxo não aparecem.">
        <div className="ds-row">
          {MOTION.map((m) => <Token key={m} name={m}><span className="motion-dot" style={{ animationDuration: `calc(var(${m}) * 4)` }} /></Token>)}
        </div>
      </Block>

      <Block title="Componentes" note="Todos em src/components/ui.tsx. Botão é sempre <button>; ícone sem texto leva aria-label.">
        <div className="ds-gallery">
          <div className="card"><h3>Button</h3>
            <div className="ds-row"><Button arrow>Ver produtos</Button><Button variant="ghost">Secundário</Button><Button variant="danger">Zerar</Button><Button small>Pequeno</Button><Button disabled>Desativado</Button><Button busy>Enviando</Button><button type="button" className="tlink">Link de texto</button></div>
            <p className="muted">48 px, caixa normal, seta no primário. Um primário por bloco. Perigo: contorno grosso, sem cor.</p>
          </div>
          <div className="card"><h3>Badge</h3>
            <div className="ds-row"><Badge>neutro</Badge><Badge tone="ok"><span className="dot" /> saudável</Badge><Badge tone="warn">drenado</Badge><Badge tone="err">fora</Badge></div>
            <p className="muted">Estado curto. Cor nunca sozinha: sempre com texto.</p>
          </div>
          <div className="card"><h3>Input</h3>
            <Field label="Requisições" type="number" defaultValue={200} />
            <p className="muted">Rótulo sempre visível acima do campo.</p>
          </div>
          <div className="card"><h3>Toggle</h3>
            <Toggle label="Receber tráfego" checked={on} onChange={setOn} />
            <p className="muted">role=switch; rótulo fixo, estado ao lado. Muda na hora, sem botão salvar.</p>
          </div>
          <div className="card"><h3>Stat</h3>
            <div className="ds-row"><Stat label="Req/s" value="42.0" /><Stat label="p95" value="88 ms" hint="últimos 60 s" /></div>
            <p className="muted">Número grande, rótulo pequeno em caixa alta.</p>
          </div>
          <div className="card"><h3>Table row</h3>
            <table className="table"><thead><tr><th>Trace</th><th>Réplica</th><th>Status</th></tr></thead>
              <tbody><tr><td className="mono">t_ab12</td><td>B</td><td><Badge tone="ok">200</Badge></td></tr>
                <tr aria-selected><td className="mono">t_cd34</td><td>A</td><td><Badge tone="err">500</Badge></td></tr></tbody></table>
            <p className="muted">Linha selecionada ganha barra preta à esquerda.</p>
          </div>
          <div className="card"><h3>Estados</h3>
            <EmptyState title="Sem traces">Use a loja ou rode um teste de carga.</EmptyState>
            <ErrorState error={new Error('Load balancer fora do ar. Rode ./start.sh e tente de novo.')} />
          </div>
        </div>
      </Block>
    </div>
  )
}
