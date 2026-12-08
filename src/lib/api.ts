import { getAttribution } from './attribution'
import { ApiError, call, type CallOptions } from './http'
import type { BankInfo, CartItem, Category, CustomerRequest, Order, Product, RequestStatus, Schedule } from '../types'

export { ApiError, errorMessage, newClientRef } from './http'

const API_URL = import.meta.env.VITE_SHEET_API_URL as string | undefined

function requireApiUrl(): string {
  if (!API_URL) {
    throw new ApiError('config')
  }
  return API_URL
}

export type Settings = {
  bank: BankInfo
  schedule: Schedule
  /** key ดิบจากแท็บ Settings สำหรับสูตรราคา — แปลงด้วย pricingFromSettings() */
  pricing?: Record<string, unknown>
  /** ลิงก์แอดเพื่อน LINE OA */
  lineOaUrl?: string
}

// Apps Script ช้าตอน cold start (หลายวินาที) — เก็บผลล่าสุดไว้ในเครื่อง เปิดซ้ำเห็นทันที แล้วค่อยอัปเดตเบื้องหลัง
const CACHE_PREFIX = 'haulio-cache:'

function readCache<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(CACHE_PREFIX + key)
    return raw ? (JSON.parse(raw) as T) : null
  } catch {
    return null
  }
}

function writeCache(key: string, value: unknown) {
  try {
    localStorage.setItem(CACHE_PREFIX + key, JSON.stringify(value))
  } catch {
    // ignore storage failures
  }
}

const GET_OPTS: CallOptions = { timeoutMs: 25_000, retries: 2 }
// อัปโหลดรูป 5 รูป + Drive ช้าได้ถึงหลายสิบวินาที
const POST_OPTS: CallOptions = { timeoutMs: 90_000, retries: 0 }

function getJson<T>(query: string): Promise<T> {
  return call<T>(`${requireApiUrl()}?${query}`, undefined, GET_OPTS)
}

function postJson<T>(body: Record<string, unknown>): Promise<T> {
  return call<T>(
    requireApiUrl(),
    { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(body) },
    POST_OPTS,
  )
}

export const cachedProducts = () => readCache<Product[]>('products')
export const cachedSettings = () => readCache<Settings>('settings')

export async function fetchProducts(): Promise<Product[]> {
  const data = await getJson<Product[]>('type=products')
  if (!Array.isArray(data)) throw new ApiError('server')
  writeCache('products', data)
  return data
}

export async function fetchSettings(): Promise<Settings> {
  const data = await getJson<Settings>('type=settings')
  if (!data || typeof data !== 'object' || !data.bank) throw new ApiError('server')
  writeCache('settings', data)
  return data
}

/** null = ไม่พบออเดอร์ / throw ApiError = เช็คไม่ได้ (ให้ลองใหม่) */
export async function fetchOrder(orderId: string): Promise<Order | null> {
  const id = orderId.trim().toUpperCase()
  if (!id) return null
  const data = await getJson<{ order?: Order | null }>(`type=order&id=${encodeURIComponent(id)}`)
  return data.order ?? null
}

export interface NewOrderPayload {
  items: CartItem[]
  total: number
  customerName: string
  customerPhone: string
  lineId: string
  address: string
  note: string
  slipBase64: string
  slipFileName: string
  clientRef: string
}

export interface OrderResult {
  orderId: string
  /** false = ออเดอร์บันทึกแล้วแต่เก็บรูปสลิปไม่สำเร็จ → ให้ลูกค้าส่งสลิปทาง LINE */
  slipSaved: boolean
}

export async function submitOrder(payload: NewOrderPayload): Promise<OrderResult> {
  const data = await postJson<{ orderId?: string; slipSaved?: boolean }>({ action: 'createOrder', ...payload, ...getAttribution() })
  if (!data.orderId) throw new ApiError('server')
  return { orderId: data.orderId, slipSaved: data.slipSaved !== false }
}

/** null = ไม่พบคำขอ / throw ApiError = โหลดไม่ได้ */
export async function fetchRequest(requestId: string): Promise<CustomerRequest | null> {
  const id = requestId.trim().toUpperCase()
  const data = await getJson<{ request?: CustomerRequest | null }>(`type=request&id=${encodeURIComponent(id)}`)
  if (!data || !('request' in data)) throw new ApiError('outdated')
  return data.request ?? null
}

export interface NewRequestItem {
  photos: { base64: string }[]
  link: string
  title: string
  qty: number
  options: string
}

/** ฝากหาหลายชิ้นในครั้งเดียว — แต่ละชิ้นได้ REQ ของตัวเอง ชื่อ LINE / เบอร์ / ประเทศ / หมายเหตุใช้ร่วมกัน */
export interface NewRequestPayload {
  items: NewRequestItem[]
  note: string
  country: Category
  lineName: string
  phone: string
  clientRef: string
}

/** คืนรหัสคำขอตามลำดับชิ้น */
export async function submitRequest(payload: NewRequestPayload): Promise<string[]> {
  // ชิ้นเดียวส่งแบบเดิมด้วย — Apps Script เวอร์ชันก่อนหน้า (ยังไม่ deploy ใหม่) ยังรับได้
  const single = payload.items.length === 1 ? payload.items[0] : {}
  const data = await postJson<{ requestId?: string; requestIds?: string[] }>({ action: 'createRequest', ...single, ...payload, ...getAttribution() })
  const ids = Array.isArray(data.requestIds) && data.requestIds.length ? data.requestIds : data.requestId ? [data.requestId] : []
  if (ids.length === 0) throw new ApiError('server')
  // เซิร์ฟเวอร์เก่าไม่รู้จัก items → สร้างแค่ชิ้นแรก
  if (ids.length < payload.items.length) throw new ApiError('outdated')
  return ids
}

export interface AcceptResult {
  ok: boolean
  /** สถานะจริงตอนนี้ (มีเมื่อ ok = false) — expired / ordered / unavailable / new */
  status?: RequestStatus
}

/** ลูกค้ากดยืนยันราคา → accepted (ok=false พร้อม status จริง ถ้ายืนยันไม่ได้) */
export async function acceptRequest(requestId: string): Promise<AcceptResult> {
  const data = await postJson<{ ok?: boolean; status?: RequestStatus }>({ action: 'acceptRequest', requestId })
  return { ok: Boolean(data.ok), status: data.status }
}

/** ย่อรูปสลิปก่อนอัปโหลด — รูปจากมือถือหลาย MB ทำให้ส่งออเดอร์ช้า สลิปอ่านออกได้ที่ 1400px */
export async function compressImage(file: File, maxSide = 1400, quality = 0.82): Promise<File> {
  try {
    const bitmap = await createImageBitmap(file)
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(bitmap.width * scale)
    canvas.height = Math.round(bitmap.height * scale)
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality))
    if (!blob || blob.size >= file.size) return file
    return new File([blob], file.name.replace(/\.[^.]+$/, '') + '.jpg', { type: 'image/jpeg' })
  } catch {
    return file // ย่อไม่ได้ (เช่น HEIC บางเครื่อง) ส่งไฟล์เดิม
  }
}

export function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const result = reader.result as string
      resolve(result.split(',')[1] ?? '')
    }
    reader.onerror = () => reject(new Error('อ่านรูปสลิปไม่ได้ ลองเลือกรูปใหม่'))
    reader.readAsDataURL(file)
  })
}
