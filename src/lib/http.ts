/**
 * ชั้นเรียก Apps Script ที่ไม่ผูกกับ Vite/DOM — `node --test` ทดสอบได้ตรงๆ (http.test.ts)
 */
export type ApiErrorKind = 'outdated' | 'network' | 'timeout' | 'server' | 'busy' | 'rejected' | 'config'

/** ข้อความภาษาไทยสำหรับลูกค้า — หน้าเว็บแสดง e.message ได้ตรงๆ */
export const API_MESSAGES: Record<Exclude<ApiErrorKind, 'rejected'>, string> = {
  outdated: 'ระบบร้านกำลังอัปเดต ส่วนนี้ยังใช้ไม่ได้ชั่วคราว ทัก LINE OA ของร้านได้เลย',
  network: 'เชื่อมต่ออินเทอร์เน็ตไม่ได้ ตรวจสัญญาณแล้วลองอีกครั้ง',
  timeout: 'ระบบร้านตอบช้ากว่าปกติ ลองอีกครั้ง',
  server: 'ระบบร้านขัดข้องชั่วคราว ลองอีกครั้งในอีกสักครู่',
  busy: 'มีลูกค้าส่งพร้อมกันหลายคน ลองกดอีกครั้ง',
  config: 'ยังเชื่อมต่อร้านไม่ได้ ลองรีเฟรชหน้าอีกครั้ง',
}

export class ApiError extends Error {
  readonly kind: ApiErrorKind
  constructor(kind: ApiErrorKind, message?: string) {
    super(message || API_MESSAGES[kind as Exclude<ApiErrorKind, 'rejected'>] || API_MESSAGES.server)
    this.kind = kind
  }
}

/** ข้อความที่ควรโชว์ลูกค้าจาก error อะไรก็ได้ (ApiError ใช้ข้อความของมัน อย่างอื่นใช้ fallback) */
export function errorMessage(e: unknown, fallback: string): string {
  return e instanceof ApiError ? e.message : fallback
}

export interface CallOptions {
  timeoutMs: number
  /** ลองซ้ำเฉพาะ error ชั่วคราว (เน็ต/timeout/5xx/หน้า HTML) — POST ห้ามลองซ้ำเอง กันออเดอร์ซ้ำ */
  retries: number
  /** หน่วงก่อนลองครั้งถัดไป (คูณจำนวนครั้ง) */
  backoffMs?: number
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/**
 * เรียก Apps Script แล้วแปลงทุกความผิดพลาดเป็น ApiError:
 * - เน็ตหลุด / timeout (cold start) → network / timeout (GET ลองซ้ำให้)
 * - ได้หน้า HTML แทน JSON (สคริปต์ throw หรือสิทธิ์ deployment ผิด) → server
 * - { error: 'unknown type' | 'unknown action' } = Apps Script ยังเป็นเวอร์ชันเก่า → outdated
 * - { error, message } อื่นๆ = เซิร์ฟเวอร์ปฏิเสธพร้อมเหตุผล → rejected (ข้อความจากเซิร์ฟเวอร์)
 */
export async function call<T>(url: string, init: RequestInit | undefined, opts: CallOptions): Promise<T> {
  let lastError: ApiError = new ApiError('server')
  for (let attempt = 0; attempt <= opts.retries; attempt++) {
    if (attempt > 0) await sleep((opts.backoffMs ?? 1200) * attempt)
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs)
    let text: string
    try {
      const res = await fetch(url, { ...init, signal: ctrl.signal })
      if (!res.ok) {
        lastError = new ApiError('server')
        continue
      }
      text = await res.text()
    } catch (e) {
      lastError = new ApiError(e instanceof DOMException && e.name === 'AbortError' ? 'timeout' : 'network')
      continue
    } finally {
      clearTimeout(timer)
    }
    let data: unknown
    try {
      data = JSON.parse(text)
    } catch {
      lastError = new ApiError('server')
      continue
    }
    const err = data && typeof data === 'object' && !Array.isArray(data) ? (data as { error?: unknown; message?: unknown }) : null
    if (err && typeof err.error === 'string' && err.error) {
      if (/^unknown (type|action)$/.test(err.error)) throw new ApiError('outdated')
      if (err.error === 'busy') throw new ApiError('busy')
      if (err.error === 'server') {
        lastError = new ApiError('server', typeof err.message === 'string' ? err.message : undefined)
        continue
      }
      throw new ApiError('rejected', typeof err.message === 'string' && err.message ? err.message : err.error)
    }
    return data as T
  }
  throw lastError
}

/** รหัสอ้างอิงต่อการกดส่ง 1 ครั้ง — กดส่งซ้ำ (เน็ตหลุด/timeout) ด้วยรหัสเดิม เซิร์ฟเวอร์คืนผลเดิมไม่สร้างแถวใหม่ */
export function newClientRef(): string {
  try {
    return crypto.randomUUID()
  } catch {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 10)
  }
}

