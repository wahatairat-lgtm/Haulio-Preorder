/**
 * สูตรราคาขาย (docs/photo-request-spec.md ข้อ 2) — ใช้ทั้งของในแคตตาล็อกและของฝากหา
 *
 *   เรทร้าน     = เรทจริง × (1 + fxBuffer)
 *   ต้นทุนสินค้า = ราคาต้นทาง × เรทร้าน
 *   ค่าขนส่ง     = max(น้ำหนัก, 0.1 kg) × shipPerKg[ประเทศ]
 *   ต้นทุนรวม   = ต้นทุนสินค้า + ค่าขนส่ง + packFee
 *   ราคาขาย     = ปัดขึ้นให้ลงท้าย 90 ของ max(ต้นทุนรวม × (1 + markup), ต้นทุนรวม + minProfit)
 *
 * สูตรเดียวกันนี้มีอีก 2 ที่ ต้องแก้ให้ตรงกันเสมอ: apps-script/Code.gs (haulioQuote) และ
 * sheet-templates/pricing.py — pricing.test.ts เทียบทั้ง TS และ Code.gs กับตัวอย่างในสเปก
 *
 * ไฟล์นี้ต้องไม่ import อะไรที่ผูกกับ Vite/DOM เพื่อให้ `node --test` รันได้ตรงๆ
 */

export type Country = 'kr' | 'jp'
export type PriceKind = 'catalog' | 'request'

export interface PricingSettings {
  fxBuffer: number
  rate: Record<Country, number>
  shipPerKg: Record<Country, number>
  packFee: number
  markup: Record<PriceKind, number>
  minProfit: Record<PriceKind, number>
  quoteValidHours: number
}

export const MIN_WEIGHT_KG = 0.1

/** ค่าเริ่มต้นเมื่อแท็บ Settings ยังไม่มี key — rate_* เป็นเรทตัวอย่าง ร้านต้องใส่เรทจริงเอง */
export const DEFAULT_PRICING: PricingSettings = {
  fxBuffer: 0.05,
  rate: { kr: 0.0247, jp: 0.2137 },
  shipPerKg: { kr: 400, jp: 450 },
  packFee: 15,
  markup: { catalog: 0.3, request: 0.35 },
  minProfit: { catalog: 80, request: 120 },
  quoteValidHours: 48,
}

/** อ่านตัวเลขจากช่องในชีต: รับ 0.05, "0.05", "5%", "฿400", "1,200" — อ่านไม่ได้ใช้ค่าเริ่มต้น */
export function settingNumber(value: unknown, fallback: number): number {
  if (typeof value === 'number') return Number.isFinite(value) ? value : fallback
  if (typeof value !== 'string') return fallback
  const s = value.trim()
  if (!s) return fallback
  const n = Number(s.replace(/[^\d.-]/g, ''))
  if (!Number.isFinite(n) || s.replace(/[^\d]/g, '') === '') return fallback
  return s.endsWith('%') ? n / 100 : n
}

/** key ที่ต้องมากกว่า 0 (ค่าอื่นเป็น 0 ได้ เช่น packFee) — ตรงกับ PRICING_POSITIVE ใน Code.gs */
const POSITIVE_KEYS = new Set(['rate_kr', 'rate_jp', 'shipPerKg_kr', 'shipPerKg_jp', 'quoteValidHours'])

/** แปลง key/value จากแท็บ Settings (ชื่อ key ตามสเปกข้อ 5) เป็น PricingSettings */
export function pricingFromSettings(raw: Record<string, unknown> | null | undefined): PricingSettings {
  const r = raw ?? {}
  const d = DEFAULT_PRICING
  // ค่าที่ทำให้ราคาเพี้ยน (เรท/ค่าส่ง/อายุราคา ≤ 0, ค่าติดลบ) ถือว่ากรอกผิด → ใช้ค่าเริ่มต้น
  const n = (key: string, fallback: number) => {
    const v = settingNumber(r[key], fallback)
    return v < 0 || (v === 0 && POSITIVE_KEYS.has(key)) ? fallback : v
  }
  return {
    fxBuffer: n('fxBuffer', d.fxBuffer),
    rate: { kr: n('rate_kr', d.rate.kr), jp: n('rate_jp', d.rate.jp) },
    shipPerKg: { kr: n('shipPerKg_kr', d.shipPerKg.kr), jp: n('shipPerKg_jp', d.shipPerKg.jp) },
    packFee: n('packFee', d.packFee),
    markup: { catalog: n('markupCatalog', d.markup.catalog), request: n('markupRequest', d.markup.request) },
    minProfit: { catalog: n('minProfitCatalog', d.minProfit.catalog), request: n('minProfitRequest', d.minProfit.request) },
    quoteValidHours: n('quoteValidHours', d.quoteValidHours),
  }
}

/** จำนวนที่ลงท้าย 90 ที่น้อยที่สุดซึ่ง >= x (543.5 → 590, 590 → 590, 591 → 690) */
export function roundUpTo90(x: number): number {
  return Math.max(90, Math.ceil((x - 90) / 100) * 100 + 90)
}

const round2 = (x: number) => Math.round(x * 100) / 100

export interface QuoteInput {
  originPrice: number
  weightKg?: number
  country: Country
  kind: PriceKind
}

export interface QuoteBreakdown {
  shopRate: number
  goodsCost: number
  weightKg: number
  shipping: number
  packFee: number
  totalCost: number
  price: number
  profit: number
  /** กำไร ÷ ต้นทุนรวม */
  markupPct: number
  /** กำไร ÷ ราคาขาย */
  marginPct: number
}

export function quotePrice(input: QuoteInput, s: PricingSettings = DEFAULT_PRICING): QuoteBreakdown {
  const shopRate = s.rate[input.country] * (1 + s.fxBuffer)
  const goodsCost = input.originPrice * shopRate
  const weightKg = Math.max(MIN_WEIGHT_KG, Number(input.weightKg) || 0)
  const shipping = weightKg * s.shipPerKg[input.country]
  const totalCost = goodsCost + shipping + s.packFee
  const target = Math.max(totalCost * (1 + s.markup[input.kind]), totalCost + s.minProfit[input.kind])
  const price = roundUpTo90(target)
  const profit = price - totalCost
  return {
    shopRate,
    goodsCost: round2(goodsCost),
    weightKg,
    shipping: round2(shipping),
    packFee: s.packFee,
    totalCost: round2(totalCost),
    price,
    profit: round2(profit),
    markupPct: totalCost > 0 ? profit / totalCost : 0,
    marginPct: price > 0 ? profit / price : 0,
  }
}

const COUNTRY_TH: Record<Country, string> = { kr: 'เกาหลี', jp: 'ญี่ปุ่น' }

/** ข้อความสำเร็จรูปให้แอดมิน copy ไปส่งใน LINE OA — Code.gs (haulioLineMessage) สร้างข้อความเดียวกันลงคอลัมน์ lineMessage */
export function quoteLineMessage(q: {
  requestId?: string
  title: string
  country: Country
  qty: number
  options?: string
  price: number
  expiresAt?: string
  trackUrl?: string
}): string {
  const lines = [
    `สวัสดีค่ะ แจ้งราคาฝากหา${q.requestId ? ` ${q.requestId}` : ''} 🛍️`,
    `${q.title} (${COUNTRY_TH[q.country]})${q.options ? ` – ${q.options}` : ''}`,
    `ราคา ${q.price.toLocaleString('en-US')} บาท/ชิ้น × ${q.qty} = ${(q.price * q.qty).toLocaleString('en-US')} บาท`,
    `รวมค่าส่งจาก${COUNTRY_TH[q.country]}ถึงไทยแล้ว`,
  ]
  if (q.expiresAt) lines.push(`ราคานี้ใช้ได้ถึง ${q.expiresAt}`)
  if (q.trackUrl) lines.push(`กดยืนยันสั่งได้ที่ ${q.trackUrl}`)
  return lines.join('\n')
}
