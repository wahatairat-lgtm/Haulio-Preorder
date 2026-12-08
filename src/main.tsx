import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import App from './App.tsx'
import { CartProvider } from './context/CartContext.tsx'
import './index.css'

// dev เท่านั้น: VITE_SHEET_API_URL=mock → ใช้ API จำลองในเบราว์เซอร์ (ไม่ต้องมี Sheet จริง) — build จริงตัดโค้ดนี้ทิ้ง
if (import.meta.env.DEV && import.meta.env.VITE_SHEET_API_URL === 'mock') {
  await import('./lib/mockApi')
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <HashRouter>
      <CartProvider>
        <App />
      </CartProvider>
    </HashRouter>
  </StrictMode>,
)
