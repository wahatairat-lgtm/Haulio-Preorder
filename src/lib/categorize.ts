import type { Product } from '../types'

export interface ProductType {
  label: string
  /** คำระดับ "หมวด" (ไม่ใช่ชื่อสินค้าแต่ละชิ้น) ที่ทำให้สินค้าหมวดนี้เจอเมื่อค้นด้วยชื่อหมวด */
  keywords: string
  test: RegExp
}

// เรียงตามลำดับความสำคัญของการจับคู่ (อันบนชนะ) — สินค้าที่ไม่เข้าเลยถือเป็น "สกินแคร์ & กันแดด" (รวมกันเป็น chip เดียว)
const RULES: ProductType[] = [
  { label: 'แคมป์ & เอาท์ดอร์', keywords: 'outdoor camp hiking jacket แคมป์ เดินป่า เอาท์ดอร์ แจ็กเก็ต', test: /snow peak|montbell|sierra cup|titanium|takibi|trekking/ },
  { label: 'เครื่องเขียน', keywords: 'stationery planner notebook pen เครื่องเขียน สมุด แพลนเนอร์', test: /hobonichi|techo|notebook|planner|kuru toga|\bpen\b/ },
  { label: 'คาแรคเตอร์', keywords: 'character plush pokemon sanrio ตุ๊กตา คาแรคเตอร์ ของสะสม', test: /pokemon|sanrio|chiikawa|hello kitty|poke peace|plush|charm/ },
  { label: 'เมคอัพ', keywords: 'makeup cosmetic เมคอัพ เครื่องสำอาง', test: /tint|cushion|foundation|lip(stick|\b)/ },
  { label: 'อาหารเสริม', keywords: 'supplement vitamin วิตามิน อาหารเสริม', test: /tablet|supplement|yakult|gummy|vitamin/ },
  { label: 'โปรตีน & เฮลตี้', keywords: 'protein shake bar healthy snack diet โปรตีน เฮลตี้ ไดเอท', test: /protein|crunt|delight project/ },
  { label: 'ขนม', keywords: 'snack sweet chocolate dessert ขนม ช็อกโกแลต ของหวาน', test: /chocolate|royce|shiroi|koibito|potato chip|caramel|cookie|snack/ },
  { label: 'ชา & มัทฉะ', keywords: 'tea matcha green ชา มัทฉะ ชาเขียว', test: /matcha|gyokuro|ocha|yamecha|ippodo|\btea\b/ },
  { label: 'กาแฟ & แก้ว', keywords: 'coffee drinkware กาแฟ', test: /blue bottle|coffee|espresso|tumbl|\bcup\b|\bmug\b|miir|kinto/ },
  { label: 'อุปกรณ์ความงาม', keywords: 'beauty tool อุปกรณ์', test: /refa|brush|comb|hair/ },
  { label: 'แฟชั่น', keywords: 'fashion apparel clothes แฟชั่น', test: /human made|\bfam\b|sock|t-shirt|\btee\b|\bcap\b|key ring|twill|matin kim|girbaud|stand oil|\bemis\b|kirsh|covernat|thisisneverthat|mahagrid|\bosoi\b|\blmc\b|wallet|\bbag\b|hoodie|sweatshirt/ },
]
const DEFAULT: ProductType = {
  label: 'สกินแคร์ & กันแดด',
  keywords: 'skincare skin care beauty cosmetic sunscreen sun uv spf สกินแคร์ บำรุงผิว ความงาม กันแดด',
  test: /./,
}

/** ลำดับ chip ที่แสดง */
export const TYPE_ORDER = [DEFAULT.label, ...RULES.map((r) => r.label)]

function ruleFor(label: string): ProductType | undefined {
  return [...RULES, DEFAULT].find((r) => r.label === label)
}

/** หมวดสินค้า: ใช้คอลัมน์ type ใน Sheet ถ้ามี ไม่งั้นเดาจากชื่อ/แบรนด์ */
export function productType(p: Product): string {
  if (p.type?.trim()) return p.type.trim()
  const text = `${p.name} ${p.brand ?? ''}`.toLowerCase()
  return (RULES.find((r) => r.test.test(text)) ?? DEFAULT).label
}

export function typeKeywords(label: string): string {
  return ruleFor(label)?.keywords ?? label
}

/** หมวดที่มีสินค้าอยู่จริง เรียงตาม TYPE_ORDER (หมวดที่ตั้งเองใน Sheet ต่อท้าย) */
export function typesIn(products: Product[]): string[] {
  const present = new Set(products.map(productType))
  const known = TYPE_ORDER.filter((t) => present.has(t))
  const custom = [...present].filter((t) => !TYPE_ORDER.includes(t)).sort()
  return [...known, ...custom]
}
