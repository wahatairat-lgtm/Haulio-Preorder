// ประเทศไหนเปิดรับอยู่ — อ่านจาก Settings (kr_openRange / jp_openRange)
// เปิดอยู่ หรือจะเปิดภายใน 14 วัน = แสดง · ปิดรอบแล้ว (รอบถัดไปยังอีกนาน) = ซ่อนทั้งแท็บ ฝากหา และตะกร้า
// อ่านช่วงวันไม่ออก/ว่าง = แสดง (ไม่รู้ ไม่ซ่อน) · ถ้าปิดทุกประเทศ = แสดงทั้งหมด (หน้าเว็บไม่ว่าง)
import type { Category, Schedule } from '../types'
import { parseWindow, roundStatus } from './window.ts'

export const ALL_CATEGORIES: Category[] = ['kr', 'jp']
const SOON_DAYS = 14
const DAY_MS = 86_400_000

export function isCategoryOpen(schedule: Schedule | null | undefined, c: Category, today = new Date()): boolean {
  const r = schedule?.[c]
  if (!r?.openRange) return true
  const w = parseWindow(r.openRange, r.shipDate, today)
  if (!w) return true
  const { state } = roundStatus(w, today)
  if (state === 'open') return true
  if (state === 'upcoming') {
    const t = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime()
    return (w.start.getTime() - t) / DAY_MS <= SOON_DAYS
  }
  return false
}

export function openCategories(schedule: Schedule | null | undefined, today = new Date()): Category[] {
  const open = ALL_CATEGORIES.filter((c) => isCategoryOpen(schedule, c, today))
  return open.length ? open : ALL_CATEGORIES
}

export const CATEGORY_LABEL: Record<Category, string> = { kr: 'เกาหลี', jp: 'ญี่ปุ่น' }
