import { useEffect } from 'react'
import { Route, Routes, useLocation } from 'react-router-dom'
import { captureAttribution } from './lib/attribution'
import { useCart } from './context/CartContext'
import CalcPage from './pages/CalcPage'
import CartPage from './pages/CartPage'
import CatalogPage from './pages/CatalogPage'
import CheckoutPage from './pages/CheckoutPage'
import LandingPage from './pages/LandingPage'
import OrderSuccessPage from './pages/OrderSuccessPage'
import RequestPage from './pages/RequestPage'
import RequestStatusPage from './pages/RequestStatusPage'
import TrackOrderPage from './pages/TrackOrderPage'
import UiKitPage from './pages/UiKitPage'
import { NavigationBar } from './ui'

export default function App() {
  const { count } = useCart()
  const { pathname, search } = useLocation()
  // เก็บ ?ref= / utm_* ทุกครั้งที่ route เปลี่ยน (measurement.md ข้อ 5)
  useEffect(() => captureAttribution(), [pathname, search])
  return (
    <>
      <Routes>
        <Route path="/" element={<CatalogPage />} />
        <Route path="/cart" element={<CartPage />} />
        <Route path="/checkout" element={<CheckoutPage />} />
        <Route path="/order/:orderId" element={<OrderSuccessPage />} />
        <Route path="/track" element={<TrackOrderPage />} />
        <Route path="/request" element={<RequestPage />} />
        <Route path="/request/:requestId" element={<RequestStatusPage />} />
        <Route path="/calc" element={<CalcPage />} />
        <Route path="/ui" element={<UiKitPage />} />
        <Route path="/welcome" element={<LandingPage />} />
      </Routes>
      {pathname !== '/welcome' && (
        <NavigationBar
        items={[
          { to: '/', label: 'หน้าแรก', icon: 'home', end: true },
          { to: '/request', label: 'ฝากหา', icon: 'camera' },
          { to: '/cart', label: 'ตะกร้า', icon: 'bag', badge: count },
          { to: '/track', label: 'เช็คสถานะ', icon: 'truck' },
        ]}
        />
      )}
    </>
  )
}
