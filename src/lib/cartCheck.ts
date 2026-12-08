/**
 * ตรวจตะกร้าที่เก็บไว้ใน localStorage กับข้อมูลล่าสุดจากร้าน — ตะกร้าอาจค้างหลายวัน
 * (สินค้าหมด/ปิดรับ/ราคาเปลี่ยน/ใบเสนอราคาฝากหาหมดอายุหรือถูกสั่งไปแล้ว)
 * ไม่ผูกกับ DOM — ทดสอบใน checks.test.ts
 */
import type { CartItem, Category, CustomerRequest, Product } from '../types'

export type LineIssue =
  | { kind: 'missing' } // ไม่มีสินค้านี้ในร้านแล้ว
  | { kind: 'unavailable' } // available = FALSE
  | { kind: 'closed'; deadline: string } // เลย deadline ของสินค้า
  | { kind: 'price'; price: number } // ราคาเปลี่ยน (แก้ให้อัตโนมัติ ไม่บล็อก)
  | { kind: 'requestMissing' }
  | { kind: 'requestExpired' }
  | { kind: 'requestOrdered' }
  | { kind: 'requestUnavailable' }
  | { kind: 'requestPending' } // ร้านถอนราคากลับเป็น new
  | { kind: 'requestPrice'; price: number }

export const lineKey = (i: Pick<CartItem, 'productId' | 'variant'>) => `${i.productId}|${i.variant ?? ''}`

/** ปัญหาที่ต้องลบรายการออกก่อนชำระเงิน (ราคาเปลี่ยนไม่บล็อก — ตะกร้าอัปเดตราคาให้) */
export const isBlocking = (issue: LineIssue) => issue.kind !== 'price' && issue.kind !== 'requestPrice'

export const ISSUE_TEXT: Record<LineIssue['kind'], string> = {
  missing: 'สินค้านี้ไม่มีในร้านแล้ว ลบออกก่อนชำระเงิน',
  unavailable: 'สินค้าหมดแล้ว ลบออกก่อนชำระเงิน',
  closed: 'ปิดรับออเดอร์สินค้านี้แล้ว ลบออกก่อนชำระเงิน',
  price: 'ราคาสินค้าอัปเดตแล้ว',
  requestMissing: 'ไม่พบคำขอฝากหานี้แล้ว ลบออกก่อนชำระเงิน',
  requestExpired: 'ราคาฝากหาหมดอายุแล้ว ลบออกแล้วทัก LINE OA ขอราคาใหม่',
  requestOrdered: 'รายการฝากหานี้สั่งซื้อไปแล้ว ลบออกจากตะกร้า',
  requestUnavailable: 'ร้านหาสินค้าฝากหานี้ไม่ได้แล้ว ลบออกก่อนชำระเงิน',
  requestPending: 'ร้านกำลังคิดราคาฝากหานี้ใหม่ ลบออกก่อน แล้วรอแจ้งราคา',
  requestPrice: 'ราคาฝากหาอัปเดตแล้ว',
}

const BKK_OFFSET = 7 * 3600_000

/**
 * เวลาสิ้นสุดของวัน deadline (เวลาไทย) — รับ "2026-10-15", ISO จากชีต (เที่ยงคืนไทย = 17:00Z),
 * "15/10/2026" หรือ "15/10/2569" — อ่านไม่ออกคืน null (ไม่บล็อก)
 */
export function deadlineEnd(deadline: string | undefined | null): number | null {
  const s = String(deadline ?? '').trim()
  if (!s) return null
  let y: number, m: number, d: number
  let match = s.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (match) {
    ;[y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])]
  } else if ((match = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/))) {
    ;[d, m, y] = [Number(match[1]), Number(match[2]), Number(match[3])]
    if (y > 2400) y -= 543
  } else if (/^\d{4}-\d{2}-\d{2}T/.test(s)) {
    const t = Date.parse(s)
    if (Number.isNaN(t)) return null
    const bkk = new Date(t + BKK_OFFSET)
    ;[y, m, d] = [bkk.getUTCFullYear(), bkk.getUTCMonth() + 1, bkk.getUTCDate()]
  } else {
    return null
  }
  if (m < 1 || m > 12 || d < 1 || d > 31) return null
  return Date.UTC(y, m - 1, d + 1) - BKK_OFFSET
}

export function deadlinePassed(deadline: string | undefined, now: number): boolean {
  const end = deadlineEnd(deadline)
  return end !== null && now >= end
}

const MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.']

/** "2026-10-15" → "15 ต.ค." · อ่านไม่ออกคืนข้อความเดิม */
export function formatDeadline(deadline: string | undefined): string {
  const end = deadlineEnd(deadline)
  if (end === null) return String(deadline ?? '')
  const day = new Date(end - 1 + BKK_OFFSET)
  return `${day.getUTCDate()} ${MONTHS[day.getUTCMonth()]}`
}

export function requestIsExpired(r: CustomerRequest, now: number): boolean {
  if (r.status === 'expired') return true
  if (r.status !== 'quoted' && r.status !== 'accepted') return false
  const t = r.quoteExpiresAt ? Date.parse(r.quoteExpiresAt) : NaN
  return !Number.isNaN(t) && t <= now
}

/**
 * @param products  รายการสินค้าล่าสุด — null = โหลดไม่ได้ ข้ามการตรวจของแคตตาล็อก
 * @param requests  ผลโหลดคำขอฝากหาตามรหัส — ไม่มี key = ยังโหลดไม่ได้ ข้าม / null = ไม่พบ
 */
export function checkCart(
  items: CartItem[],
  products: Product[] | null,
  requests: Record<string, CustomerRequest | null>,
  now: number,
  closedCategories: Category[] = [], // ประเทศที่ปิดรอบแล้ว (rounds.ts) — สินค้าแคตตาล็อกของประเทศนั้นสั่งไม่ได้
): Map<string, LineIssue> {
  const out = new Map<string, LineIssue>()
  const byId = products ? new Map(products.map((p) => [p.id, p])) : null
  for (const item of items) {
    const key = lineKey(item)
    if (item.requestId) {
      if (!(item.requestId in requests)) continue
      const r = requests[item.requestId]
      if (!r) out.set(key, { kind: 'requestMissing' })
      else if (r.status === 'ordered') out.set(key, { kind: 'requestOrdered' })
      else if (r.status === 'unavailable') out.set(key, { kind: 'requestUnavailable' })
      else if (requestIsExpired(r, now)) out.set(key, { kind: 'requestExpired' })
      else if (r.status === 'new' || r.quote == null) out.set(key, { kind: 'requestPending' })
      else if (r.quote !== item.price) out.set(key, { kind: 'requestPrice', price: r.quote })
      continue
    }
    if (!byId) continue
    const p = byId.get(item.productId)
    if (!p) out.set(key, { kind: 'missing' })
    else if (!p.available) out.set(key, { kind: 'unavailable' })
    else if (closedCategories.includes(p.category)) out.set(key, { kind: 'closed', deadline: '' })
    else if (deadlinePassed(p.deadline, now)) out.set(key, { kind: 'closed', deadline: p.deadline ?? '' })
    else if (Number.isFinite(p.price) && p.price > 0 && p.price !== item.price) out.set(key, { kind: 'price', price: p.price })
  }
  return out
}

/** ประเทศของแต่ละบรรทัด (ใช้บอกรอบ/วันส่งของเกาหลีและญี่ปุ่นแยกกัน) */
export function cartCategories(items: CartItem[], products: Product[] | null): Category[] {
  const byId = new Map((products ?? []).map((p) => [p.id, p.category]))
  const set = new Set<Category>()
  for (const i of items) {
    const c = i.category ?? byId.get(i.productId)
    if (c === 'kr' || c === 'jp') set.add(c)
  }
  return (['kr', 'jp'] as const).filter((c) => set.has(c))
}
