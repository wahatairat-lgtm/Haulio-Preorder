// edge cases ของ flow ลูกค้า (docs/edge-cases.md) — รันด้วย `npm test`
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { afterEach, test } from 'node:test'
import vm from 'node:vm'
import { checkCart, cartCategories, deadlineEnd, deadlinePassed, formatDeadline, isBlocking, lineKey } from './cartCheck.ts'
import { compressPhoto } from './compress.ts'
import { ApiError, call, errorMessage } from './http.ts'
import { DEFAULT_PRICING, pricingFromSettings } from './pricing.ts'
import { addressError, linkError, nameError, normalizePhone, phoneError } from './validate.ts'
import type { CartItem, CustomerRequest, Product } from '../types.ts'

// ───────────── validate ─────────────

test('normalizePhone: Thai mobile/landline formats', () => {
  assert.equal(normalizePhone('081-234-5678'), '0812345678')
  assert.equal(normalizePhone(' 081 234 5678 '), '0812345678')
  assert.equal(normalizePhone('+66 81 234 5678'), '0812345678')
  assert.equal(normalizePhone('66812345678'), '0812345678')
  assert.equal(normalizePhone('02-123-4567'), '021234567')
  assert.equal(normalizePhone('+1 415 555 0100'), '+14155550100')
  for (const bad of ['', '12345', '081234567', '08123456789', '0112345678', 'abcdefghij', '1234567890'])
    assert.equal(normalizePhone(bad), null, bad)
  assert.equal(phoneError('0812345678'), null)
  assert.match(phoneError('0812')!, /ไม่ถูกต้อง/)
})

test('nameError / addressError / linkError', () => {
  assert.equal(nameError('สมหญิง ใจดี'), null)
  assert.equal(nameError('Mai'), null)
  assert.ok(nameError('  '))
  assert.ok(nameError('ก'))
  assert.ok(nameError('12345'))
  assert.ok(nameError('x'.repeat(81)))
  assert.ok(addressError('กทม'))
  assert.ok(addressError('99/1 ถ.สุขุมวิท แขวงคลองเตย เขตคลองเตย กรุงเทพ'))
  assert.equal(addressError('99/1 ถ.สุขุมวิท แขวงคลองเตย เขตคลองเตย กรุงเทพ 10110'), null)
  assert.equal(linkError(''), null)
  assert.equal(linkError('https://www.musinsa.com/products/1'), null)
  assert.ok(linkError('musinsa.com/x'))
  assert.ok(linkError('javascript:alert(1)'))
})

// ───────────── cart check ─────────────

const NOW = Date.parse('2026-12-08T05:00:00Z') // 12:00 เวลาไทย
const P = (over: Partial<Product>): Product => ({ id: 'K01', name: 'x', category: 'kr', price: 590, imageUrl: '', available: true, ...over })
const line = (over: Partial<CartItem>): CartItem => ({ productId: 'K01', name: 'x', price: 590, imageUrl: '', qty: 1, ...over })
const R = (over: Partial<CustomerRequest>): CustomerRequest => ({
  id: 'REQ-AB12', createdAt: '', country: 'kr', title: 't', photoUrls: [], qty: 1, quote: 790, status: 'accepted',
  quoteExpiresAt: '2026-12-09T05:00:00Z', ...over,
})

test('deadline parsing (Bangkok end of day)', () => {
  assert.equal(deadlineEnd('2026-12-08'), Date.parse('2026-12-08T17:00:00Z'))
  // Sheets ส่ง Date เป็นเที่ยงคืนไทย = 17:00Z วันก่อน
  assert.equal(deadlineEnd('2026-12-07T17:00:00.000Z'), Date.parse('2026-12-08T17:00:00Z'))
  assert.equal(deadlineEnd('8/12/2569'), Date.parse('2026-12-08T17:00:00Z'))
  assert.equal(deadlineEnd('8/12/2026'), Date.parse('2026-12-08T17:00:00Z'))
  assert.equal(deadlineEnd('ปิด 17 ต.ค.'), null)
  assert.equal(deadlineEnd(''), null)
  assert.equal(deadlinePassed('2026-12-08', NOW), false) // วันนี้ยังสั่งได้ถึงเที่ยงคืน
  assert.equal(deadlinePassed('2026-12-07', NOW), true)
  assert.equal(deadlinePassed('อ่านไม่ออก', NOW), false)
  assert.equal(formatDeadline('2026-10-15'), '15 ต.ค.')
  assert.equal(formatDeadline('เร็วๆนี้'), 'เร็วๆนี้')
})

test('checkCart: stale catalog lines', () => {
  const items = [
    line({ productId: 'K01' }),
    line({ productId: 'K02' }),
    line({ productId: 'K03' }),
    line({ productId: 'K04', price: 490 }),
    line({ productId: 'K05' }),
    line({ productId: 'GONE' }),
  ]
  const products = [
    P({ id: 'K01' }),
    P({ id: 'K02', available: false }),
    P({ id: 'K03', deadline: '2026-12-01' }),
    P({ id: 'K04', price: 690 }),
    P({ id: 'K05', deadline: '2026-12-31' }),
  ]
  const r = checkCart(items, products, {}, NOW)
  assert.equal(r.get(lineKey(items[0])), undefined)
  assert.deepEqual(r.get(lineKey(items[1])), { kind: 'unavailable' })
  assert.equal(r.get(lineKey(items[2]))?.kind, 'closed')
  assert.deepEqual(r.get(lineKey(items[3])), { kind: 'price', price: 690 })
  assert.equal(r.get(lineKey(items[4])), undefined)
  assert.deepEqual(r.get(lineKey(items[5])), { kind: 'missing' })
  assert.equal(isBlocking({ kind: 'price', price: 1 }), false)
  assert.equal(isBlocking({ kind: 'unavailable' }), true)
  // โหลดสินค้าไม่ได้ → ไม่ตัดสินอะไร (ไม่บล็อกลูกค้าเพราะเน็ต)
  assert.equal(checkCart(items, null, {}, NOW).size, 0)
})

test('checkCart: request lines', () => {
  const item = line({ productId: 'REQ-AB12', requestId: 'REQ-AB12', price: 790 })
  const k = lineKey(item)
  const run = (r: CustomerRequest | null) => checkCart([item], [], { 'REQ-AB12': r }, NOW).get(k)
  assert.equal(run(R({})), undefined)
  assert.equal(run(R({ status: 'quoted' })), undefined)
  assert.deepEqual(run(R({ quoteExpiresAt: '2026-12-08T04:59:00Z' })), { kind: 'requestExpired' })
  assert.deepEqual(run(R({ status: 'expired' })), { kind: 'requestExpired' })
  assert.deepEqual(run(R({ status: 'ordered' })), { kind: 'requestOrdered' })
  assert.deepEqual(run(R({ status: 'unavailable' })), { kind: 'requestUnavailable' })
  assert.deepEqual(run(R({ status: 'new', quote: null })), { kind: 'requestPending' })
  assert.deepEqual(run(R({ quote: 890 })), { kind: 'requestPrice', price: 890 })
  assert.deepEqual(run(null), { kind: 'requestMissing' })
  // ยังโหลดคำขอไม่ได้ (ไม่มี key) → ข้าม
  assert.equal(checkCart([item], [], {}, NOW).size, 0)
})

test('cartCategories: mixed kr + jp, old cart lines without category', () => {
  const items = [line({ productId: 'K01' }), line({ productId: 'REQ-X', requestId: 'REQ-X', category: 'jp' })]
  assert.deepEqual(cartCategories(items, [P({ id: 'K01', category: 'kr' })]), ['kr', 'jp'])
  assert.deepEqual(cartCategories(items, null), ['jp'])
})

// ───────────── pricing settings fallback ─────────────

test('pricing: blank / zero / negative Settings fall back to spec defaults (TS + Code.gs)', () => {
  const raw = { rate_kr: 0, rate_jp: '-0.2', shipPerKg_kr: '', quoteValidHours: '0', packFee: 0, markupRequest: '-5%', minProfitCatalog: 0 }
  const s = pricingFromSettings(raw)
  assert.equal(s.rate.kr, DEFAULT_PRICING.rate.kr)
  assert.equal(s.rate.jp, DEFAULT_PRICING.rate.jp)
  assert.equal(s.shipPerKg.kr, DEFAULT_PRICING.shipPerKg.kr)
  assert.equal(s.quoteValidHours, 48)
  assert.equal(s.packFee, 0) // 0 ได้ (ไม่มีค่าแพ็ค)
  assert.equal(s.minProfit.catalog, 0)
  assert.equal(s.markup.request, DEFAULT_PRICING.markup.request)
  assert.deepEqual(pricingFromSettings(undefined), DEFAULT_PRICING)

  const code = readFileSync(new URL('../../apps-script/Code.gs', import.meta.url), 'utf8')
  const gas = vm.runInContext(`${code}\n;({ haulioPricing })`, vm.createContext({})) as { haulioPricing: (m: unknown) => Record<string, number> }
  const g = gas.haulioPricing(raw)
  assert.equal(g.rate_kr, DEFAULT_PRICING.rate.kr)
  assert.equal(g.rate_jp, DEFAULT_PRICING.rate.jp)
  assert.equal(g.quoteValidHours, 48)
  assert.equal(g.packFee, 0)
  assert.equal(g.markupRequest, DEFAULT_PRICING.markup.request)
})

// ───────────── http layer ─────────────

const realFetch = globalThis.fetch
afterEach(() => {
  globalThis.fetch = realFetch
})

function stubFetch(responses: (() => Promise<Response>)[]) {
  let i = 0
  globalThis.fetch = (async () => {
    const r = responses[Math.min(i, responses.length - 1)]
    i++
    return r()
  }) as typeof fetch
  return () => i
}
const ok = (body: unknown) => async () => new Response(JSON.stringify(body))
const opts = { timeoutMs: 200, retries: 2, backoffMs: 1 }

test('http: old Apps Script (unknown type/action) → outdated, no retry', async () => {
  const calls = stubFetch([ok({ error: 'unknown type' })])
  await assert.rejects(call('u', undefined, opts), (e: unknown) => e instanceof ApiError && e.kind === 'outdated' && /อัปเดต/.test(e.message))
  assert.equal(calls(), 1)
  stubFetch([ok({ error: 'unknown action' })])
  await assert.rejects(call('u', { method: 'POST' }, opts), (e: unknown) => e instanceof ApiError && e.kind === 'outdated')
})

test('http: network failure / HTML error page retried, then succeed', async () => {
  const calls = stubFetch([
    async () => {
      throw new TypeError('Failed to fetch')
    },
    async () => new Response('<!DOCTYPE html><html>Script error</html>'),
    ok({ fine: true }),
  ])
  assert.deepEqual(await call('u', undefined, opts), { fine: true })
  assert.equal(calls(), 3)
})

test('http: cold-start timeout gives up with Thai timeout message', async () => {
  globalThis.fetch = ((_u: unknown, init?: RequestInit) =>
    new Promise((_res, rej) => init?.signal?.addEventListener('abort', () => rej(new DOMException('aborted', 'AbortError'))))) as typeof fetch
  await assert.rejects(call('u', undefined, { timeoutMs: 20, retries: 1, backoffMs: 1 }), (e: unknown) => e instanceof ApiError && e.kind === 'timeout')
})

test('http: POST is never retried automatically (no duplicate orders)', async () => {
  const calls = stubFetch([
    async () => {
      throw new TypeError('Failed to fetch')
    },
  ])
  await assert.rejects(call('u', { method: 'POST' }, { timeoutMs: 200, retries: 0 }), (e: unknown) => e instanceof ApiError && e.kind === 'network')
  assert.equal(calls(), 1)
})

test('http: server rejection carries server message; busy maps to busy', async () => {
  stubFetch([ok({ error: 'invalid', message: 'ต้องแนบรูปอย่างน้อย 1 รูป' })])
  await assert.rejects(call('u', undefined, opts), (e: unknown) => e instanceof ApiError && e.kind === 'rejected' && e.message === 'ต้องแนบรูปอย่างน้อย 1 รูป')
  stubFetch([ok({ error: 'busy' })])
  await assert.rejects(call('u', undefined, opts), (e: unknown) => e instanceof ApiError && e.kind === 'busy')
  assert.equal(errorMessage(new Error('boom'), 'fallback'), 'fallback')
  assert.equal(errorMessage(new ApiError('network'), 'fallback'), new ApiError('network').message)
})

test('http: arrays and non-error objects pass through', async () => {
  stubFetch([ok([{ id: 'K01' }])])
  assert.deepEqual(await call('u', undefined, opts), [{ id: 'K01' }])
  stubFetch([ok({ ok: false, status: 'expired' })])
  assert.deepEqual(await call('u', undefined, opts), { ok: false, status: 'expired' })
})

// ───────────── photo checks ─────────────

test('compressPhoto rejects non-image, empty and undecodable HEIC files with Thai messages', async () => {
  const g = globalThis as unknown as { createImageBitmap?: unknown }
  const prev = g.createImageBitmap
  g.createImageBitmap = async () => {
    throw new Error('cannot decode')
  }
  try {
    await assert.rejects(compressPhoto(new File(['%PDF'], 'menu.pdf', { type: 'application/pdf' })), /ไม่ใช่ไฟล์รูป/)
    await assert.rejects(compressPhoto(new File([], 'empty.jpg', { type: 'image/jpeg' })), /ว่างเปล่า/)
    await assert.rejects(compressPhoto(new File(['x'], 'IMG_1.HEIC', { type: 'image/heic' })), /HEIC/)
    // JPEG เล็กที่เบราว์เซอร์ถอดไม่ได้ ส่งไฟล์เดิมได้เลย
    const small = new File(['abc'], 'a.jpg', { type: 'image/jpeg' })
    assert.equal(await compressPhoto(small), small)
  } finally {
    g.createImageBitmap = prev
  }
})

// ───────────── policy text (marketing/PLAN.md "นโยบายร้าน") ─────────────

test('policy text matches the shop policy table', async () => {
  const { POLICY, CHECKOUT_ACK } = await import('./policy.ts')
  const all = Object.values(POLICY).join(' ') + CHECKOUT_ACK
  assert.doesNotMatch(all, /ไม่คืนเงินทุกกรณี|แต้ม|VIP|ชวนเพื่อน/)
  assert.match(POLICY.refund, /คืนเงินเฉพาะรายการนั้น/)
  assert.match(POLICY.slip, /24 ชม/)
  assert.match(POLICY.fx, /10%/)
  assert.match(POLICY.late, /14 วัน/)
  assert.match(POLICY.damage, /3 วัน/)
  assert.match(POLICY.hours, /10:00–21:00/)
})

// ───────────── attribution (measurement.md ข้อ 5) ─────────────

test('attribution: clean, hash + search params, first/last touch', async () => {
  const { cleanAttr, readParams, mergeTouch } = await import('./attribution.ts')
  assert.equal(cleanAttr('IG-Bio!!'), 'ig-bio')
  assert.equal(cleanAttr('x'.repeat(50)).length, 40)
  assert.equal(readParams('', '#/welcome'), null)
  assert.equal(readParams('?fbclid=abc', '#/welcome')?.ref, undefined)
  assert.deepEqual(readParams('?ref=a', '#/welcome?utm_source=IG'), { at: '', ref: 'a', utm_source: 'ig' })
  const d1 = Date.parse('2026-12-15T10:00:00Z')
  let s = mergeTouch({}, readParams('', '#/welcome?ref=a'), d1)
  s = mergeTouch(s, readParams('', '#/request'), d1 + 1000) // ไม่มีพารามิเตอร์ = ไม่แตะ
  s = mergeTouch(s, readParams('', '#/request?ref=b'), d1 + 86_400_000)
  assert.equal(s.first?.ref, 'a')
  assert.equal(s.last?.ref, 'b')
  s = mergeTouch(s, readParams('', '#/?ref=c'), d1 + 61 * 86_400_000) // first เก่ากว่า 60 วัน → เริ่มใหม่
  assert.equal(s.first?.ref, 'c')
})

test('rounds: closed round hidden, open/blank shown, never empty', async () => {
  const { openCategories, isCategoryOpen } = await import('./rounds.ts')
  const today = new Date(2026, 11, 8)
  const schedule = { kr: { openRange: '1 – 17 ต.ค.', shipDate: '19 ต.ค.' }, jp: { openRange: '1 ต.ค. – 3 ม.ค.', shipDate: '5 ม.ค.' } }
  assert.deepEqual(openCategories(schedule, today), ['jp'])
  assert.equal(isCategoryOpen(schedule, 'kr', new Date(2027, 8, 20)), true) // เปิดอีกไม่เกิน 14 วัน
  assert.deepEqual(openCategories({ kr: { openRange: '', shipDate: '' }, jp: schedule.jp }, today), ['kr', 'jp'])
  const allClosed = { kr: schedule.kr, jp: { openRange: '1 – 5 พ.ย.', shipDate: '' } }
  assert.deepEqual(openCategories(allClosed, today), ['kr', 'jp'])
  assert.deepEqual(openCategories(null, today), ['kr', 'jp'])
})

test('checkCart: catalog item of a closed round is blocked', () => {
  const p = { id: 'K01', name: 'x', category: 'kr', price: 490, available: true } as Product
  const item = { productId: 'K01', name: 'x', price: 490, qty: 1 } as CartItem
  assert.equal(checkCart([item], [p], {}, NOW, ['kr']).get(lineKey(item))?.kind, 'closed')
  assert.equal(checkCart([item], [p], {}, NOW, []).size, 0)
})
