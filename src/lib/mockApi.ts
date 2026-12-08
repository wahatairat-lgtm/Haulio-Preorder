/**
 * API จำลองสำหรับ dev (VITE_SHEET_API_URL=mock) — ทำงานแทน Apps Script ทั้งหมดในเบราว์เซอร์
 * โหลดจาก main.tsx เฉพาะตอน `npm run dev` เท่านั้น
 *
 * คำขอตัวอย่าง: REQ-DEMO (แจ้งราคาแล้ว) · REQ-NEW1 (รอราคา) · REQ-OLD1 (หมดอายุ) · REQ-GONE (หาไม่ได้)
 * ทดสอบแจ้งราคาคำขอที่ส่งเอง: เปิด console แล้วพิมพ์ mockQuote('REQ-XXXX', 14000, 0.2)
 *
 * จำลองความผิดพลาด (docs/edge-cases.md) — พิมพ์ใน console, ค่าจำไว้ใน localStorage จนสั่ง mockFail({}):
 *   mockFail({ outdated: true })    Apps Script เวอร์ชันเก่า: request/createRequest/acceptRequest → unknown type/action
 *   mockFail({ offline: true })     เน็ตหลุดทุกคำขอ (fetch throw)
 *   mockFail({ failNext: 2 })       2 คำขอถัดไปเน็ตหลุด แล้วกลับมาปกติ (ดู GET ลองซ้ำเอง)
 *   mockFail({ html: true })        Apps Script throw → ได้หน้า HTML แทน JSON
 *   mockFail({ slowMs: 40000 })     cold start ช้ากว่า timeout (GET 25 วิ)
 *   mockFail({ busy: true })        POST → { error: 'busy' } (รอ lock ไม่ได้)
 *   mockFail({ postTimeoutOnce: true }) POST ครั้งถัดไปบันทึกแล้วแต่เน็ตหลุดก่อนได้คำตอบ (ทดสอบกดซ้ำไม่สร้างซ้ำ)
 *   mockFail({ slipFail: true })    createOrder สำเร็จแต่เก็บสลิปไม่ได้ (slipSaved: false)
 *   mockFail({ blankSettings: true }) แท็บ Settings ว่าง (ไม่มีเลขบัญชี/รอบ/ราคา)
 *   mockProduct('K01', { available: false })  แก้สินค้าในร้าน (ตะกร้าค้าง) · mockProduct('K01', null) ลบสินค้า
 *   mockExpire('REQ-DEMO', 20)      ให้ราคาหมดอายุในอีก 20 วินาที (เปิดหน้าค้างไว้)
 *   mockStatus('REQ-DEMO', 'ordered')  เปลี่ยนสถานะคำขอ (เหมือนแอดมินแก้ในชีต)
 *   mockShip('HLMOCKXXXX', 'TH1234567890')  ออเดอร์ส่งแล้วพร้อมเลขพัสดุ (ดูที่ #/track)
 */
import { DEFAULT_PRICING, quotePrice } from './pricing'
import type { CustomerRequest, Order, Product, RequestStatus } from '../types'

const BASE = import.meta.env.BASE_URL
const STORE = 'haulio-mock-requests'
const FAIL_KEY = 'haulio-mock-fail'
const PRODUCT_KEY = 'haulio-mock-products'
const REF_KEY = 'haulio-mock-refs'
const ORDER_KEY = 'haulio-mock-orders'

interface FailConfig {
  outdated?: boolean
  offline?: boolean
  failNext?: number
  html?: boolean
  slowMs?: number
  busy?: boolean
  postTimeoutOnce?: boolean
  slipFail?: boolean
  blankSettings?: boolean
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}
const writeJson = (key: string, v: unknown) => localStorage.setItem(key, JSON.stringify(v))
const fail = () => readJson<FailConfig>(FAIL_KEY, {})
const HOUR = 3600_000

const PRODUCTS: Product[] = [
  { id: 'K01', name: 'Beauty of Joseon Relief Sun 50ml', category: 'kr', brand: 'Beauty of Joseon', price: 590, imageUrl: '', available: true },
  { id: 'K03', name: 'COSRX Advanced Snail 96 Mucin Power Essence 100ml', category: 'kr', brand: 'COSRX', price: 590, imageUrl: '', available: true },
  { id: 'C01', name: 'Elixir Sunscreen', category: 'jp', brand: 'Elixir', price: 1190, imageUrl: '', available: true },
]

const BLANK_SETTINGS = {
  bank: { bankName: '', accountName: '', accountNumber: '', promptpay: '' },
  schedule: { kr: { openRange: '', shipDate: '' }, jp: { openRange: '', shipDate: '' } },
  pricing: {},
  lineOaUrl: '',
}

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

function products(): Product[] {
  const over = readJson<Record<string, Partial<Product> | null>>(PRODUCT_KEY, {})
  return PRODUCTS.filter((p) => over[p.id] !== null).map((p) => ({ ...p, ...(over[p.id] ?? {}) }))
}

// ใบเสนอราคาหมดอายุทั้งตอน quoted และ accepted (ยังไม่จ่าย) — ตรงกับ Code.gs isExpired
function publicView(r: CustomerRequest): CustomerRequest {
  const expired =
    (r.status === 'quoted' || r.status === 'accepted') && !!r.quoteExpiresAt && new Date(r.quoteExpiresAt).getTime() < Date.now()
  return { ...r, status: expired ? 'expired' : r.status, photoUrls: photoMemory.get(r.id) ?? r.photoUrls }
}

const realFetch = window.fetch.bind(window)

window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
  if (!url.startsWith('mock')) return realFetch(input, init)
  const f = fail()
  const isGet = !init?.method || init.method === 'GET'
  if (f.slowMs) {
    // เคารพ AbortController ของ api.ts (timeout) เหมือน fetch จริง
    await new Promise<void>((resolve, reject) => {
      const t = setTimeout(resolve, f.slowMs)
      init?.signal?.addEventListener('abort', () => {
        clearTimeout(t)
        reject(new DOMException('aborted', 'AbortError'))
      })
    })
  } else {
    await wait()
  }
  if (f.offline) throw new TypeError('Failed to fetch (mock offline)')
  if (f.failNext) {
    writeJson(FAIL_KEY, { ...f, failNext: f.failNext - 1 })
    throw new TypeError('Failed to fetch (mock failNext)')
  }
  if (f.html) return new Response('<!DOCTYPE html><html><body>TypeError: Cannot read properties of null (mock)</body></html>', { headers: { 'Content-Type': 'text/html' } })
  if (!isGet && f.busy) return json({ error: 'busy' })

  const params = new URLSearchParams(url.split('?')[1] ?? '')
  const all = load()

  if (isGet) {
    const type = params.get('type')
    if (type === 'products') return json(products())
    if (type === 'settings') return json(f.blankSettings ? BLANK_SETTINGS : SETTINGS)
    if (type === 'order') {
      const o = readJson<Record<string, Order>>(ORDER_KEY, {})[(params.get('id') ?? '').trim().toUpperCase()]
      return json({ order: o ?? null })
    }
    if (type === 'request' && !f.outdated) {
      const r = all[(params.get('id') ?? '').trim().toUpperCase()]
      return json({ request: r ? publicView(r) : null })
    }
    return json({ error: 'unknown type' })
  }

  const body = JSON.parse(String(init.body ?? '{}'))
  const refs = readJson<Record<string, string>>(REF_KEY, {})
  const respond = (payload: unknown) => {
    // บันทึกแล้วแต่คำตอบหาย (เน็ตหลุด) — ลูกค้ากดซ้ำด้วย clientRef เดิมต้องได้ผลเดิม
    if (f.postTimeoutOnce) {
      writeJson(FAIL_KEY, { ...f, postTimeoutOnce: false })
      throw new TypeError('Failed to fetch (mock postTimeoutOnce)')
    }
    return json(payload)
  }
  if (body.action === 'createRequest' && !f.outdated) {
    type MockItem = { photos?: { base64: string }[]; title?: string; link?: string; qty?: number; options?: string }
    const items: MockItem[] = Array.isArray(body.items) && body.items.length ? (body.items as MockItem[]) : [body as MockItem]
    if (body.clientRef && refs[body.clientRef]) {
      const prev = String(refs[body.clientRef]).split(',')
      return json({ requestId: prev[0], requestIds: prev, duplicate: true })
    }
    if (items.some((it) => !it.photos?.length)) return json({ error: 'invalid', message: 'ต้องแนบรูปอย่างน้อย 1 รูป' })
    const ids = items.map((it) => {
      const photos = it.photos ?? []
      const id = 'REQ-' + Math.random().toString(36).slice(2, 6).toUpperCase()
      photoMemory.set(
        id,
        photos.slice(0, 5).map((p) => `data:image/jpeg;base64,${p.base64}`),
      )
      all[id] = {
        id,
        createdAt: new Date().toISOString(),
        country: body.country,
        title: it.title ?? '',
        link: it.link,
        photoUrls: [],
        qty: it.qty ?? 1,
        options: it.options,
        note: body.note,
        quote: null,
        status: 'new',
      }
      console.info('[mock] createRequest', id, `${photos.length} photos`)
      return id
    })
    save(all)
    if (body.clientRef) writeJson(REF_KEY, { ...refs, [body.clientRef]: ids.join(',') })
    return respond({ requestId: ids[0], requestIds: ids })
  }
  if (body.action === 'acceptRequest' && !f.outdated) {
    const r = all[String(body.requestId ?? '').toUpperCase()]
    if (!r) return json({ ok: false, status: 'unavailable' })
    const status = publicView(r).status
    if (status === 'accepted') return json({ ok: true })
    if (status !== 'quoted') return json({ ok: false, status })
    r.status = 'accepted'
    save(all)
    return json({ ok: true })
  }
  if (body.action === 'createOrder') {
    if (body.clientRef && refs[body.clientRef]) return json({ orderId: refs[body.clientRef], slipSaved: !f.slipFail, duplicate: true })
    if (!Array.isArray(body.items) || body.items.length === 0) return json({ error: 'invalid', message: 'ตะกร้าว่าง' })
    for (const item of body.items ?? []) if (item.requestId && all[item.requestId]) all[item.requestId].status = 'ordered'
    save(all)
    const orderId = 'HLMOCK' + Math.random().toString(36).slice(2, 6).toUpperCase()
    if (body.clientRef) writeJson(REF_KEY, { ...refs, [body.clientRef]: orderId })
    writeJson(ORDER_KEY, {
      ...readJson(ORDER_KEY, {}),
      [orderId]: { id: orderId, items: body.items, total: body.total, customerName: '', customerPhone: '', address: '', slipUrl: '', status: 'pending', createdAt: new Date().toISOString(), trackingNo: '' },
    })
    console.info('[mock] createOrder', orderId, body.items.length, 'lines', body.total, 'ref', body.ref, 'refFirst', body.refFirst)
    return respond({ orderId, slipSaved: !f.slipFail })
  }
  return json({ error: 'unknown action' })
}

const g = window as unknown as Record<string, unknown>

/** console helper: เปิด/ปิดการจำลองความผิดพลาด — mockFail({}) = ปกติ */
g.mockFail = (cfg: FailConfig) => {
  writeJson(FAIL_KEY, cfg ?? {})
  return fail()
}

/** console helper: แก้สินค้าในร้าน (null = ลบออกจากร้าน) — mockProduct() ล้างทั้งหมด */
g.mockProduct = (id?: string, patch?: Partial<Product> | null) => {
  if (!id) {
    localStorage.removeItem(PRODUCT_KEY)
    return products()
  }
  writeJson(PRODUCT_KEY, { ...readJson(PRODUCT_KEY, {}), [id]: patch === null ? null : { ...(readJson<Record<string, Partial<Product>>>(PRODUCT_KEY, {})[id] ?? {}), ...patch } })
  return products()
}

/** console helper: ราคาหมดอายุในอีก n วินาที (ติดลบ = หมดไปแล้ว) */
g.mockExpire = (id: string, seconds: number) => {
  const all = load()
  if (!all[id]) return 'not found'
  all[id].quoteExpiresAt = new Date(Date.now() + seconds * 1000).toISOString()
  save(all)
  return all[id].quoteExpiresAt
}

/** console helper: เปลี่ยนสถานะคำขอ เหมือนแอดมินแก้ในชีต */
g.mockStatus = (id: string, status: RequestStatus) => {
  const all = load()
  if (!all[id]) return 'not found'
  all[id].status = status
  save(all)
  return status
}

/** console helper: ออเดอร์ส่งแล้ว + เลขพัสดุ (เหมือนแอดมินกรอก status = shipped, trackingNo) */
g.mockShip = (orderId: string, trackingNo: string) => {
  const all = readJson<Record<string, Order>>(ORDER_KEY, {})
  if (!all[orderId]) return 'not found'
  all[orderId] = { ...all[orderId], status: 'shipped', trackingNo }
  writeJson(ORDER_KEY, all)
  return all[orderId]
}

/** console helper: แจ้งราคาคำขอ (เหมือนแอดมินกรอก originPrice/weightKg แล้วตั้ง status = quoted) */
g.mockQuote = (id: string, originPrice: number, weightKg = 0.1) => {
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
g.mockReset = () => {
  localStorage.removeItem(STORE)
  localStorage.removeItem(FAIL_KEY)
  localStorage.removeItem(PRODUCT_KEY)
  localStorage.removeItem(REF_KEY)
  localStorage.removeItem(ORDER_KEY)
  return Object.keys(load())
}

console.info('[mock] Haulio API จำลองทำงานอยู่ — คำขอตัวอย่าง REQ-DEMO / REQ-NEW1 / REQ-OLD1 / REQ-GONE')
if (Object.keys(fail()).length) console.warn('[mock] กำลังจำลองความผิดพลาด', fail(), '— ปิดด้วย mockFail({})')
