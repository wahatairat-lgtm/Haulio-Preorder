import type { RequestStatus } from '../types'

/** รหัสคำขอฝากหาที่เคยส่งจากเครื่องนี้ — ให้ลูกค้ากลับมาดูสถานะได้โดยไม่ต้องจำรหัส */
const KEY = 'haulio-my-requests'

export function myRequestIds(): string[] {
  try {
    const raw = localStorage.getItem(KEY)
    return raw ? (JSON.parse(raw) as string[]) : []
  } catch {
    return []
  }
}

export function rememberRequestId(id: string) {
  try {
    localStorage.setItem(KEY, JSON.stringify([id, ...myRequestIds().filter((x) => x !== id)].slice(0, 10)))
  } catch {
    // ignore storage failures
  }
}

export const isRequestId = (s: string) => /^REQ-[A-Z0-9]{4,}$/i.test(s.trim())

export const REQUEST_STATUS: Record<RequestStatus, { text: string; cls: string; detail: string }> = {
  new: {
    text: 'รอแจ้งราคา',
    cls: 'bg-tertiary-container text-on-tertiary-container',
    detail: 'ร้านกำลังหาสินค้าและคิดราคา จะแจ้งราคาทาง LINE OA และที่หน้านี้ภายใน 24 ชม. (เวลาทำการ 10:00–21:00 น.)',
  },
  quoted: {
    text: 'แจ้งราคาแล้ว',
    cls: 'bg-primary-container text-on-primary-container',
    detail: 'ตรวจราคาแล้วกดยืนยันสั่งก่อนหมดเวลา',
  },
  accepted: {
    text: 'ยืนยันแล้ว',
    cls: 'bg-secondary-container text-on-secondary-container',
    detail: 'ยืนยันราคาแล้ว ชำระเงินและแนบสลิปเพื่อสั่งซื้อ',
  },
  ordered: {
    text: 'สั่งซื้อแล้ว',
    cls: 'bg-surface-container-highest text-on-surface',
    detail: 'รายการนี้อยู่ในออเดอร์แล้ว เช็คสถานะได้ที่หน้า “เช็คสถานะ” ด้วยรหัสออเดอร์',
  },
  unavailable: {
    text: 'หาไม่ได้',
    cls: 'bg-error-container text-on-error-container',
    detail: 'ขออภัย ร้านหาสินค้านี้ไม่ได้หรือสินค้าหมด ลองส่งคำขอสินค้าอื่นได้เลย',
  },
  expired: {
    text: 'ราคาหมดอายุ',
    cls: 'bg-surface-container-highest text-on-surface-variant',
    detail: 'ราคานี้หมดเวลาแล้ว ทัก LINE OA ร้านคิดราคาใหม่ให้เสมอ',
  },
}

export function formatThaiDateTime(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleString('th-TH', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) + ' น.'
}
