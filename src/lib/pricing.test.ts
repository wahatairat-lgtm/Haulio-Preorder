// รันด้วย `npm test` (node --test — Node 22.6+ อ่าน TypeScript ได้เอง ไม่ต้องลง test runner เพิ่ม)
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import {
  DEFAULT_PRICING,
  pricingFromSettings,
  quoteLineMessage,
  quotePrice,
  roundUpTo90,
  settingNumber,
  type PricingSettings,
} from './pricing.ts'

// ตัวอย่างในสเปกใช้เรท KRW 0.0247 (= ค่าเริ่มต้น rate_kr)
const SPEC: PricingSettings = { ...DEFAULT_PRICING, rate: { ...DEFAULT_PRICING.rate, kr: 0.0247 } }

test('spec example: กันแดด 50ml ₩14,000 0.1 kg → 590', () => {
  const q = quotePrice({ originPrice: 14000, weightKg: 0.1, country: 'kr', kind: 'catalog' }, SPEC)
  assert.equal(Math.round(q.goodsCost), 363)
  assert.equal(q.shipping, 40)
  assert.equal(Math.round(q.totalCost), 418)
  assert.equal(q.price, 590)
})

test('spec example: เซ็ตสกินแคร์ ₩45,000 0.8 kg → 1,990', () => {
  const q = quotePrice({ originPrice: 45000, weightKg: 0.8, country: 'kr', kind: 'catalog' }, SPEC)
  assert.equal(Math.round(q.goodsCost), 1167)
  assert.equal(q.shipping, 320)
  assert.equal(Math.round(q.totalCost), 1502)
  assert.equal(q.price, 1990)
})

test('weight below 0.1 kg (or missing) is charged as 0.1 kg', () => {
  const a = quotePrice({ originPrice: 14000, weightKg: 0.02, country: 'kr', kind: 'catalog' }, SPEC)
  const b = quotePrice({ originPrice: 14000, country: 'kr', kind: 'catalog' }, SPEC)
  assert.equal(a.shipping, 40)
  assert.equal(b.shipping, 40)
})

test('minProfit wins for cheap items; request uses its own markup/minProfit', () => {
  // ต้นทุนรวมต่ำ → 30% ได้กำไรไม่ถึง 80 → ใช้ ต้นทุน + 80
  const cheap = quotePrice({ originPrice: 3000, weightKg: 0.1, country: 'kr', kind: 'catalog' }, SPEC)
  assert.ok(cheap.profit >= 80)
  const req = quotePrice({ originPrice: 3000, weightKg: 0.1, country: 'kr', kind: 'request' }, SPEC)
  assert.ok(req.profit >= 120)
  assert.ok(req.price >= cheap.price)
})

test('roundUpTo90', () => {
  assert.equal(roundUpTo90(543.5), 590)
  assert.equal(roundUpTo90(590), 590)
  assert.equal(roundUpTo90(590.01), 690)
  assert.equal(roundUpTo90(1952.7), 1990)
  assert.equal(roundUpTo90(10), 90)
})

test('settings parsing: numbers, strings, percents, blanks fall back', () => {
  assert.equal(settingNumber('5%', 0), 0.05)
  assert.equal(settingNumber('0.05', 0), 0.05)
  assert.equal(settingNumber('฿1,200', 0), 1200)
  assert.equal(settingNumber('', 7), 7)
  assert.equal(settingNumber('ใส่เรท', 7), 7)
  const s = pricingFromSettings({ shipPerKg_jp: 500, markupRequest: '40%', rate_kr: '' })
  assert.equal(s.shipPerKg.jp, 500)
  assert.equal(s.markup.request, 0.4)
  assert.equal(s.rate.kr, DEFAULT_PRICING.rate.kr)
  assert.equal(s.quoteValidHours, 48)
})

// Code.gs ต้องให้ผลเดียวกับ pricing.ts — โหลดไฟล์จริงใน sandbox แล้วเทียบ
const gas = (() => {
  const code = readFileSync(new URL('../../apps-script/Code.gs', import.meta.url), 'utf8')
  const ctx = vm.createContext({})
  return vm.runInContext(`${code}\n;({ haulioQuote, haulioPricing, haulioLineMessage })`, ctx) as {
    haulioQuote: (o: number, w: number, c: string, k: string, p?: unknown) => number
    haulioPricing: (m: Record<string, unknown>) => unknown
    haulioLineMessage: (q: unknown) => string
  }
})()

test('Code.gs haulioQuote matches spec examples', () => {
  assert.equal(gas.haulioQuote(14000, 0.1, 'kr', 'catalog'), 590)
  assert.equal(gas.haulioQuote(45000, 0.8, 'kr', 'catalog'), 1990)
})

test('Code.gs and pricing.ts agree across a grid of inputs and settings', () => {
  const raw = { rate_jp: '0.22', shipPerKg_kr: 380, fxBuffer: '3%', minProfitRequest: 150 }
  const ts = pricingFromSettings(raw)
  const gp = gas.haulioPricing(raw)
  for (const country of ['kr', 'jp'] as const)
    for (const kind of ['catalog', 'request'] as const)
      for (const origin of [500, 3000, 14000, 45000, 120000])
        for (const w of [0, 0.1, 0.35, 0.8, 2.5]) {
          const expected = quotePrice({ originPrice: origin, weightKg: w, country, kind }, ts).price
          assert.equal(gas.haulioQuote(origin, w, country, kind, gp), expected, `${country}/${kind}/${origin}/${w}`)
        }
})

test('LINE message is identical in pricing.ts and Code.gs', () => {
  const q = { requestId: 'REQ-AB12', title: 'Tamburins hand cream', country: 'kr' as const, qty: 2, options: 'กลิ่น 000', price: 790, expiresAt: '10/12/2026 18:00 น.', trackUrl: 'https://x.github.io/Haulio-Preorder/#/request/REQ-AB12' }
  const msg = quoteLineMessage(q)
  assert.equal(gas.haulioLineMessage(q), msg)
  assert.match(msg, /790 บาท\/ชิ้น × 2 = 1,580 บาท/)
})
