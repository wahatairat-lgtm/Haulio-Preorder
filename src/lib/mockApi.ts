/**
 * API จำลองสำหรับ dev (VITE_SHEET_API_URL=mock) — ทำงานแทน Apps Script ทั้งหมดในเบราว์เซอร์
 * โหลดจาก main.tsx เฉพาะตอน `npm run dev` เท่านั้น
 *
 * คำขอตัวอย่าง: REQ-DEMO (แจ้งราคาแล้ว) · REQ-NEW1 (รอราคา) · REQ-OLD1 (หมดอายุ) · REQ-GONE (หาไม่ได้)
 * ทดสอบแจ้งราคาคำขอที่ส่งเอง: เปิด console แล้วพิมพ์ mockQuote('REQ-XXXX', 14000, 0.2)
 */
import { DEFAULT_PRICING, quotePrice } from './pricing'
import type { CustomerRequest, Product } from '../types'

const BASE = import.meta.env.BASE_URL
const STORE = 'haulio-mock-requests'
const HOUR = 3600_000

const PRODUCTS: Product[] = [
  { id: 'K01', name: 'Beauty of Joseon Relief Sun 50ml', category: 'kr', brand: 'Beauty of Joseon', price: 590, imageUrl: '', available: true },
  { id: 'K03', name: 'COSRX Advanced Snail 96 Mucin Power Essence 100ml', category: 'kr', brand: 'COSRX', price: 590, imageUrl: '', available: true },
  { id: 'C01', name: 'Elixir Sunscreen', category: 'jp', brand: 'Elixir', price: 1190, imageUrl: '', available: true },
]

const SETTINGS = {
  bank: { bankName: 'ธนาคารตัวอย่าง (mock)', accountName: 'Haulio Mock', accountNumber: '000-0-00000-0', promptpay: '0812345678' },
  schedule: { kr: { openRange: '1-5 ม.ค. 70', shipDate: '10 ม.ค. 70' }, jp: { openRange: '1-5 ม.ค. 70', shipDate: '12 ม.ค. 70' } },
  pricing: { rate_kr: '0.0247', rate_jp: '0.2137', shipPerKg_kr: 400, shipPerKg_jp: 450 },
  lineOaUrl: 'https://line.me/R/ti/p/@example',
}

const price = (origin: number, w: number, country: 'kr' | 'jp' = 'kr') =>
  quotePrice({ originPrice: origin, weightKg: w, country, kind: 'request' }, DEFAULT_PRICING).price

function seed(): Record<string, CustomerRequest> {
  const now = Date.now()
  const base = { createdAt: new Date(now - 26 * HOUR).toISOString(), photoUrls: [`${BASE}products/K01.jpg`], qty: 1, link: '', options: '', note: '' }
  return {
    'REQ-DEMO': { ...base, id: 'REQ-DEMO', country: 'kr', title: 'Tamburins Perfume Hand Cream 30ml', qty: 2, options: 'กลิ่น 000', quote: price(32000, 0.15), quoteExpiresAt: new Date(now + 40 * HOUR).toISOString(), status: 'quoted', link: 'https://example.com/tamburins' },
    'REQ-NEW1': { ...base, id: 'REQ-NEW1', country: 'jp', title: 'Muji Aroma Diffuser', quote: null, status: 'new', photoUrls: [`${BASE}products/C01.jpg`] },
    'REQ-OLD1': { ...base, id: 'REQ-OLD1', country: 'kr', title: 'Romand Glasting Water Tint', quote: price(9900, 0.1), quoteExpiresAt: new Date(now - 2 * HOUR).toISOString(), status: 'quoted' },
    'REQ-GONE': { ...base, id: 'REQ-GONE', country: 'jp', title: 'Limited Sanrio Pouch', quote: null, status: 'unavailable' },
  }
}

function load(): Record<string, CustomerRequest> {
  try {
    const raw = localStorage.getItem(STORE)
    if (raw) return JSON.parse(raw)
  } catch {
    // ignore
  }
  const s = seed()
  save(s)
  return s
}

function save(all: Record<string, CustomerRequest>) {
  try {
    localStorage.setItem(STORE, JSON.stringify(all))
  } catch {
    // ignore quota
  }
}

// รูปที่ลูกค้าแนบเก็บในหน่วยความจำ (localStorage เล็กเกินสำหรับรูป 1MB × 5) — รีโหลดแล้วรูปจะหาย ถือว่าพอสำหรับ dev
const photoMemory = new Map<string, string[]>()

const json = (body: unknown) => new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } })
const wait = () => new Promise((r) => setTimeout(r, 450))

function publicView(r: CustomerRequest): CustomerRequest {
  const expired = r.status === 'quoted' && !!r.quoteExpiresAt && new Date(r.quoteExpiresAt).getTime() < Date.now()
  return { ...r, status: expired ? 'expired' : r.status, photoUrls: photoMemory.get(r.id) ?? r.photoUrls }
}

const realFetch = window.fetch.bind(window)

window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
  if (!url.startsWith('mock')) return realFetch(input, init)
  await wait()
  const params = new URLSearchParams(url.split('?')[1] ?? '')
  const all = load()

  if (!init?.method || init.method === 'GET') {
    const type = params.get('type')
    if (type === 'products') return json(PRODUCTS)
    if (type === 'settings') return json(SETTINGS)
    if (type === 'order') return json({ order: null })
    if (type === 'request') {
      const r = all[(params.get('id') ?? '').toUpperCase()]
      return json({ request: r ? publicView(r) : null })
    }
    return json({ error: 'unknown type' })
  }

  const body = JSON.parse(String(init.body ?? '{}'))
  if (body.action === 'createRequest') {
    const id = 'REQ-' + Math.random().toString(36).slice(2, 6).toUpperCase()
    photoMemory.set(
      id,
      (body.photos as { base64: string }[]).map((p) => `data:image/jpeg;base64,${p.base64}`),
    )
    all[id] = {
      id,
      createdAt: new Date().toISOString(),
      country: body.country,
      title: body.title,
      link: body.link,
      photoUrls: [],
      qty: body.qty,
      options: body.options,
      note: body.note,
      quote: null,
      status: 'new',
    }
    save(all)
    console.info('[mock] createRequest', id, `${body.photos.length} photos`, body.photos.map((p: { base64: string }) => `${Math.round((p.base64.length * 3) / 4 / 1024)}KB`))
    return json({ requestId: id })
  }
  if (body.action === 'acceptRequest') {
    const r = all[body.requestId]
    if (!r || publicView(r).status !== 'quoted') return json({ ok: false })
    r.status = 'accepted'
    save(all)
    return json({ ok: true })
  }
  if (body.action === 'createOrder') {
    for (const item of body.items ?? []) if (item.requestId && all[item.requestId]) all[item.requestId].status = 'ordered'
    save(all)
    return json({ orderId: 'HLMOCK' + Math.random().toString(36).slice(2, 6).toUpperCase() })
  }
  return json({ error: 'unknown action' })
}

/** console helper: แจ้งราคาคำขอ (เหมือนแอดมินกรอก originPrice/weightKg แล้วตั้ง status = quoted) */
;(window as unknown as Record<string, unknown>).mockQuote = (id: string, originPrice: number, weightKg = 0.1) => {
  const all = load()
  const r = all[id]
  if (!r) return 'not found'
  r.quote = price(originPrice, weightKg, r.country)
  r.status = 'quoted'
  r.quoteExpiresAt = new Date(Date.now() + DEFAULT_PRICING.quoteValidHours * HOUR).toISOString()
  save(all)
  return r.quote
}

/** console helper: ล้างข้อมูลจำลองกลับเป็นตัวอย่างเริ่มต้น */
;(window as unknown as Record<string, unknown>).mockReset = () => {
  localStorage.removeItem(STORE)
  return Object.keys(load())
}

console.info('[mock] Haulio API จำลองทำงานอยู่ — คำขอตัวอย่าง REQ-DEMO / REQ-NEW1 / REQ-OLD1 / REQ-GONE')
