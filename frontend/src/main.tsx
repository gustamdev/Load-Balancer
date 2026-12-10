import { StrictMode, Suspense, lazy } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Route, Routes } from 'react-router-dom'
import '@fontsource/archivo/400.css'
import '@fontsource/archivo/500.css'
import '@fontsource/archivo/700.css'
import '@fontsource/archivo/800.css'
import './styles/tokens.css'
import './styles/base.css'

const Store = lazy(() => import('./pages/Store'))
const Admin = lazy(() => import('./pages/Admin'))
const Design = lazy(() => import('./pages/Design'))

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <Suspense fallback={<p className="muted" style={{ padding: 24 }}>Carregando…</p>}>
        <Routes>
          <Route path="/" element={<Store />} />
          <Route path="/admin" element={<Admin />} />
          <Route path="/design" element={<Design />} />
          <Route path="*" element={<p style={{ padding: 24 }}>Página não encontrada. <a href="/">Voltar à loja</a></p>} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  </StrictMode>,
)
