import { useEffect, useMemo, useState } from 'react'
import { useCart } from '../context/CartContext'
import { cachedProducts, cachedSettings, fetchProducts, fetchRequest, fetchSettings, type Settings } from '../lib/api'
import { checkCart, isBlocking, type LineIssue } from '../lib/cartCheck'
import { ALL_CATEGORIES, openCategories } from '../lib/rounds'
import type { CustomerRequest, Product } from '../types'
import { useNow } from './useNow'

/**
 * ตรวจตะกร้า (จาก localStorage อาจค้างหลายวัน) กับข้อมูลล่าสุดของร้าน
 * - สินค้าหมด/ปิดรับ/ไม่มีแล้ว, ฝากหาหมดอายุ/สั่งไปแล้ว → บล็อกการชำระเงินจนกว่าจะลบออก
 * - ราคาเปลี่ยน → อัปเดตราคาในตะกร้าให้ แล้วบอกลูกค้า
 * - โหลดไม่ได้ (เน็ต/cold start) → ไม่บล็อก เซิร์ฟเวอร์ตรวจซ้ำตอนสร้างออเดอร์
 */
export function useCartCheck() {
  const { items, updatePrices } = useCart()
  const [products, setProducts] = useState<Product[] | null>(() => cachedProducts())
  const [settings, setSettings] = useState<Settings | null>(() => cachedSettings())
  const [settingsError, setSettingsError] = useState(false)
  const [requests, setRequests] = useState<Record<string, CustomerRequest | null>>({})
  const [fresh, setFresh] = useState(false)
  const now = useNow(30_000)

  const requestIds = useMemo(() => items.flatMap((i) => (i.requestId ? [i.requestId] : [])).sort().join(','), [items])

  useEffect(() => {
    let alive = true
    fetchProducts()
      .then((p) => alive && setProducts(p))
      .catch(() => {})
      .finally(() => alive && setFresh(true))
    fetchSettings()
      .then((s) => alive && setSettings(s))
      .catch(() => alive && setSettingsError(true))
    return () => {
      alive = false
    }
  }, [])

  useEffect(() => {
    if (!requestIds) return
    let alive = true
    for (const id of requestIds.split(',')) {
      fetchRequest(id)
        .then((r) => alive && setRequests((prev) => ({ ...prev, [id]: r })))
        .catch(() => {}) // โหลดไม่ได้ = ไม่รู้ ไม่บล็อก
    }
    return () => {
      alive = false
    }
  }, [requestIds])

  // ใช้รายการสินค้าจาก cache ตัดสินเฉพาะเรื่องราคา/หมด หลังได้ข้อมูลสดแล้วเท่านั้น
  const closedCats = useMemo(() => {
    if (!settings) return []
    const open = openCategories(settings.schedule, new Date(now))
    return ALL_CATEGORIES.filter((c) => !open.includes(c))
  }, [settings, now])
  const issues = useMemo(
    () => checkCart(items, fresh ? products : null, requests, now, closedCats),
    [items, fresh, products, requests, now, closedCats],
  )

  useEffect(() => {
    const prices = new Map<string, number>()
    for (const [key, issue] of issues) {
      if (issue.kind === 'price' || issue.kind === 'requestPrice') prices.set(key, issue.price)
    }
    if (prices.size === 0) return
    updatePrices(prices)
  }, [issues, updatePrices])

  const blocking = useMemo(() => [...issues.values()].some(isBlocking), [issues])

  return {
    issues,
    blocking,
    products,
    settings,
    /** โหลดการตั้งค่า (เลขบัญชี) ไม่ได้และไม่มี cache */
    settingsMissing: settingsError && !settings,
  }
}

export type { LineIssue }
