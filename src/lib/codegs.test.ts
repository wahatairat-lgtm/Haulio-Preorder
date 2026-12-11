// apps-script/Code.gs รันใน node พร้อม SpreadsheetApp / DriveApp / LockService ปลอม (เก็บในหน่วยความจำ)
// ไม่ได้แทนการทดสอบบน Apps Script จริง แต่จับ logic ของ edge cases ได้: กันซ้ำ, lock, สถานะคำขอ, flags, Drive พัง
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'

type Cell = unknown
class FakeSheet {
  rows: Cell[][]
  name: string
  constructor(name: string, rows: Cell[][] = []) {
    this.name = name
    this.rows = rows
  }
  getName() {
    return this.name
  }
  getLastRow() {
    return this.rows.length
  }
  getLastColumn() {
    return this.rows.reduce((m, r) => {
      let w = r.length
      while (w > 0 && (r[w - 1] === '' || r[w - 1] === undefined)) w--
      return Math.max(m, w)
    }, 0)
  }
  appendRow(row: Cell[]) {
    this.rows.push([...row])
  }
  setFrozenRows() {}
  getDataRange() {
    return this.getRange(1, 1, Math.max(this.rows.length, 1), Math.max(this.getLastColumn(), 1))
  }
  getRange(r: number, c: number, nr = 1, nc = 1) {
    const rows = this.rows
    const cell = (i: number, j: number) => {
      const v = rows[r - 1 + i]?.[c - 1 + j]
      return v === undefined ? '' : v
    }
    return {
      getValues: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => cell(i, j))),
      getValue: () => cell(0, 0),
      setValue: (v: Cell) => {
        while (rows.length < r) rows.push([])
        const row = rows[r - 1]
        while (row.length < c) row.push('')
        row[c - 1] = v
      },
    }
  }
}

interface World {
  sheets: Record<string, FakeSheet>
  files: { id: string; name: string; trashed: boolean }[]
  folders: { id: string; name: string; trashed: boolean }[]
  lockFree: boolean
  driveBroken: boolean
  props: Record<string, string>
  cache?: Record<string, string>
  shared?: string[]
  pushes?: { url: string; to: string; text: string; auth: string; images: string[] }[]
  pushStatus?: number
}

function load(world: World) {
  const code = readFileSync(new URL('../../apps-script/Code.gs', import.meta.url), 'utf8')
  let uuid = 0
  const mkFolder = (f: World['folders'][number]) => ({
    getId: () => f.id,
    isTrashed: () => f.trashed,
    createFile: (blob: { name: string }) => {
      if (world.driveBroken) throw new Error('Drive quota')
      const file = { id: 'F' + world.files.length, name: blob.name, trashed: false }
      world.files.push(file)
      return {
        getId: () => file.id,
        setSharing: () => (world.shared ??= []).push(file.name),
        setName: (n: string) => (file.name = n),
        setTrashed: (t: boolean) => (file.trashed = t),
      }
    },
  })
  const ss = {
    getSheetByName: (n: string) => world.sheets[n] ?? null,
    insertSheet: (n: string) => (world.sheets[n] = new FakeSheet(n)),
  }
  const ctx = vm.createContext({
    console: { error: () => {}, log: () => {} },
    SpreadsheetApp: { openById: () => ss, getActiveSpreadsheet: () => ss, flush: () => {} },
    LockService: { getScriptLock: () => ({ tryLock: () => world.lockFree, releaseLock: () => {} }) },
    PropertiesService: {
      getScriptProperties: () => ({ getProperty: (k: string) => world.props[k] ?? null, setProperty: (k: string, v: string) => (world.props[k] = v) }),
    },
    CacheService: {
      getScriptCache: () => ({ get: (k: string) => world.cache?.[k] ?? null, put: (k: string, v: string) => ((world.cache ??= {})[k] = v) }),
    },
    DriveApp: {
      Access: {},
      Permission: {},
      getFolderById: (id: string) => {
        const f = world.folders.find((x) => x.id === id)
        if (!f) throw new Error('not found')
        return mkFolder(f)
      },
      getFoldersByName: (name: string) => {
        const list = world.folders.filter((f) => f.name === name)
        let i = 0
        return { hasNext: () => i < list.length, next: () => mkFolder(list[i++]) }
      },
      createFolder: (name: string) => {
        const f = { id: 'D' + world.folders.length, name, trashed: false }
        world.folders.push(f)
        return mkFolder(f)
      },
    },
    Utilities: {
      getUuid: () => `0000000${++uuid}-aaaa-bbbb-cccc-dddddddddddd`.slice(-36),
      base64Decode: (b: string) => b,
      newBlob: (_b: unknown, _m: string, name: string) => ({ name }),
      formatDate: (d: Date, _tz: string, fmt: string) => {
        const t = new Date(d.getTime() + 7 * 3600_000)
        const p = (n: number) => String(n).padStart(2, '0')
        return fmt === 'yyyy-MM-dd' ? `${t.getUTCFullYear()}-${p(t.getUTCMonth() + 1)}-${p(t.getUTCDate())}` : t.toISOString()
      },
    },
    UrlFetchApp: {
      fetch: (url: string, opt: { payload: string; headers: Record<string, string> }) => {
        const p = JSON.parse(opt.payload)
        ;(world.pushes ??= []).push({ url, to: p.to, text: p.messages[0].text, auth: opt.headers.Authorization, images: p.messages.slice(1).map((m: { type: string; originalContentUrl: string }) => m.type + ':' + m.originalContentUrl) })
        const code = world.pushStatus ?? 200
        return { getResponseCode: () => code, getContentText: () => (code === 200 ? '{}' : '{"message":"bad token"}') }
      },
    },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (s: string) => ({ setMimeType: () => JSON.parse(s) }) },
  })
  vm.runInContext(code, ctx)
  const call = (fn: string, ...args: unknown[]) => (ctx[fn] as (...a: unknown[]) => unknown)(...args)
  return {
    get: (q: Record<string, string>) => call('doGet', { parameter: q }) as Record<string, unknown>,
    post: (body: unknown) => call('doPost', { postData: { contents: typeof body === 'string' ? body : JSON.stringify(body) } }) as Record<string, unknown>,
    call,
  }
}

const REQ_HEAD = ['requestId', 'createdAt', 'customerName', 'lineName', 'phone', 'country', 'title', 'link', 'photoUrls', 'qty', 'options', 'note', 'originPrice', 'weightKg', 'quote', 'quoteExpiresAt', 'status', 'adminNote', 'lineMessage']
const HOUR = 3600_000

function world(): World {
  const reqRow = (id: string, status: string, quote: number | '', expiresInH: number | null) => {
    const r: Cell[] = REQ_HEAD.map(() => '')
    r[0] = id
    r[5] = 'kr'
    r[6] = 'title ' + id
    r[9] = 1
    r[14] = quote
    r[15] = expiresInH === null ? '' : new Date(Date.now() + expiresInH * HOUR)
    r[16] = status
    return r
  }
  return {
    sheets: {
      Products: new FakeSheet('Products', [
        ['id', 'name', 'category', 'price', 'imageUrl', 'description', 'deadline', 'variants', 'available'],
        ['K01', 'Sun', 'kr', 590, '', '', '', '', 'TRUE'],
        ['K02', 'Gone', 'kr', 490, '', '', '', '', 'FALSE'],
        ['P001', 'ขนม', 'เกาหลี', 199, '', '', new Date('2020-01-01T17:00:00Z'), 'A, B', 'TRUE'],
        ['BAD', 'no price', 'kr', '', '', '', '', '', 'TRUE'],
      ]),
      // ชีตเก่า: หัว 10 คอลัมน์ แต่แถวเดิมมี lineId ในคอลัมน์ที่ 11
      Orders: new FakeSheet('Orders', [
        ['orderId', 'createdAt', 'customerName', 'customerPhone', 'address', 'note', 'itemsJson', 'total', 'slipUrl', 'status'],
        ['HLOLD0001', new Date(), 'สมหญิง ใจดี', '0812345678', '99 ถนน 10110', '', '[]', 590, 'x', 'paid', 'line_old'],
      ]),
      Settings: new FakeSheet('Settings', [['key', 'value'], ['bankName', 'KBank'], ['rate_kr', 0]]),
      Requests: new FakeSheet('Requests', [
        REQ_HEAD,
        reqRow('REQ-AAAA', 'quoted', 790, 10),
        reqRow('REQ-OLD1', 'quoted', 790, -1),
        reqRow('REQ-ACC1', 'accepted', 790, -1),
        reqRow('REQ-ORD1', 'ordered', 790, -5),
        reqRow('REQ-GONE', 'unavailable', '', null),
        reqRow('REQ-NOPR', 'quoted', '', 10),
      ]),
    },
    files: [],
    folders: [{ id: 'TRASHED', name: 'Haulio Preorder Slips', trashed: true }],
    lockFree: true,
    driveBroken: false,
    props: {},
  }
}

const order = (over: Record<string, unknown> = {}) => ({
  action: 'createOrder',
  items: [{ productId: 'K01', name: 'Sun', price: 590, imageUrl: '', qty: 2 }],
  total: 1180,
  customerName: 'สมหญิง ใจดี',
  customerPhone: '0812345678',
  lineId: 'mai',
  address: '99/1 ถนน 10110',
  note: '',
  slipBase64: 'AAAA',
  slipFileName: 'slip.jpg',
  clientRef: 'ref-order-0001',
  ref: 'IG-Bio!!',
  refFirst: 'oc-261222',
  ...over,
})

test('Code.gs: unknown type / action and malformed body', () => {
  const api = load(world())
  assert.deepEqual(api.get({ type: 'nope' }), { error: 'unknown type' })
  assert.deepEqual(api.post({ action: 'nope' }), { error: 'unknown action' })
  assert.equal(api.post('not json').error, 'invalid')
})

test('Code.gs: readProducts normalises Thai category, Date deadline, broken price', () => {
  const api = load(world())
  const products = api.get({ type: 'products' }) as unknown as { id: string; category: string; deadline: string; available: boolean }[]
  const p = Object.fromEntries(products.map((x) => [x.id, x]))
  assert.equal(p.P001.category, 'kr')
  assert.equal(p.P001.deadline, '2020-01-02')
  assert.equal(p.BAD.available, false)
  assert.equal(p.K02.available, false)
})

test('Code.gs: settings with blank / zero keys still answer', () => {
  const s = load(world()).get({ type: 'settings' }) as { bank: { accountNumber: string }; pricing: Record<string, unknown>; lineOaUrl: string }
  assert.equal(s.bank.accountNumber, '')
  assert.equal(s.lineOaUrl, '')
})

test('Code.gs: createOrder appends with legacy columns, adds clientRef/flags headers, dedupes retry', () => {
  const w = world()
  const api = load(w)
  const r1 = api.post(order())
  assert.match(String(r1.orderId), /^HL[0-9A-F]{8}$/)
  assert.equal(r1.slipSaved, true)
  const sheet = w.sheets.Orders
  assert.deepEqual(sheet.rows[0].slice(10), ['lineId', 'clientRef', 'flags', 'trackingNo', 'adminNote', 'ref', 'refFirst', 'utmSource', 'utmMedium', 'utmCampaign', 'utmContent'])
  const row = sheet.rows[2]
  assert.equal(row[3], "'0812345678")
  assert.equal(row[10], 'mai')
  assert.equal(row[11], 'ref-order-0001')
  assert.equal(row[12], '')
  assert.equal(row[15], 'ig-bio')
  assert.equal(row[16], 'oc-261222')
  // slip ไม่ได้ไปอยู่ในโฟลเดอร์ที่อยู่ในถังขยะ
  assert.ok(w.folders.some((f) => f.name === 'Haulio Preorder Slips' && !f.trashed))
  // กดซ้ำด้วย clientRef เดิม → ออเดอร์เดิม ไม่มีแถวใหม่
  const r2 = api.post(order())
  assert.equal(r2.orderId, r1.orderId)
  assert.equal(sheet.rows.length, 3)
})

test('Code.gs: createOrder flags stale cart instead of rejecting a paid order', () => {
  const w = world()
  const api = load(w)
  const res = api.post(
    order({
      clientRef: 'ref-order-0002',
      items: [
        { productId: 'K01', name: 'Sun', price: 490, qty: 1 },
        { productId: 'K02', name: 'Gone', price: 490, qty: 1 },
        { productId: 'P001', name: 'ขนม', price: 199, qty: 1 },
        { productId: 'REQ-OLD1', requestId: 'REQ-OLD1', name: 'ฝากหา', price: 790, qty: 1 },
        { productId: 'REQ-AAAA', requestId: 'REQ-AAAA', name: 'ฝากหา', price: 790, qty: 1 },
      ],
      total: 9999,
    }),
  )
  assert.ok(res.orderId)
  const flags = String(w.sheets.Orders.rows.at(-1)![12])
  for (const want of ['K01 ราคาในตะกร้า 490 ≠ 590', 'K02 สินค้าหมด', 'P001 เลยวันปิดรับ', 'REQ-OLD1 ราคาหมดอายุ', 'ยอดรวม 9999'])
    assert.ok(flags.includes(want), `${want} in ${flags}`)
  assert.ok(!flags.includes('REQ-AAAA'))
  // คำขอในออเดอร์ → ordered
  const req = load(w).get({ type: 'request', id: 'REQ-AAAA' }).request as { status: string }
  assert.equal(req.status, 'ordered')
})

test('Code.gs: createOrder rejects unusable payloads, survives Drive failure, busy lock', () => {
  const w = world()
  let api = load(w)
  assert.equal(api.post(order({ items: [] })).error, 'invalid')
  assert.equal(api.post(order({ slipBase64: '' })).error, 'invalid')
  assert.equal(api.post(order({ customerPhone: ' ' })).error, 'invalid')
  w.driveBroken = true
  const res = api.post(order({ clientRef: 'ref-order-0003' }))
  assert.equal(res.slipSaved, false)
  assert.ok(String(w.sheets.Orders.rows.at(-1)![12]).includes('สลิปอัปโหลดไม่สำเร็จ'))
  w.driveBroken = false
  w.lockFree = false
  api = load(w)
  assert.deepEqual(api.post(order({ clientRef: 'ref-order-0004' })), { error: 'busy' })
})

test('Code.gs: findOrder shows trackingNo but never adminNote', () => {
  const w = world()
  const api = load(w)
  const { orderId } = api.post(order()) as { orderId: string }
  const sheet = w.sheets.Orders
  const head = sheet.rows[0] as string[]
  const row = sheet.rows.at(-1)!
  row[head.indexOf('trackingNo')] = ' TH1234567890 '
  row[head.indexOf('adminNote')] = 'คืนเงิน K01 ของหมด'
  row[head.indexOf('status')] = 'shipped'
  const o = api.get({ type: 'order', id: orderId }).order as Record<string, unknown>
  assert.equal(o.trackingNo, 'TH1234567890')
  assert.equal(o.status, 'shipped')
  assert.ok(!JSON.stringify(o).includes('คืนเงิน'))
})

test('Code.gs: findOrder is case-insensitive and hides address / full phone', () => {
  const o = load(world()).get({ type: 'order', id: ' hlold0001 ' }).order as Record<string, unknown>
  assert.equal(o.id, 'HLOLD0001')
  assert.equal(o.address, '')
  assert.equal(o.customerPhone, '••••••5678')
  assert.equal(o.customerName, 'สมหญิง')
  assert.equal(load(world()).get({ type: 'order', id: 'HLNOPE' }).order, null)
  assert.equal(load(world()).get({ type: 'order' }).order, null)
})

test('Code.gs: request states seen by customer', () => {
  const api = load(world())
  const st = (id: string) => (api.get({ type: 'request', id }).request as { status: string; quote: number | null } | null)
  assert.equal(st('req-aaaa')!.status, 'quoted')
  assert.equal(st('REQ-OLD1')!.status, 'expired')
  assert.equal(st('REQ-ACC1')!.status, 'expired') // ยืนยันแล้วแต่ไม่จ่ายจนเลยเวลา
  assert.equal(st('REQ-ORD1')!.status, 'ordered') // จ่ายแล้วไม่หมดอายุ
  assert.equal(st('REQ-NOPR')!.status, 'new') // quoted แต่ลืมใส่ราคา
  assert.equal(st('REQ-NOPR')!.quote, null)
  assert.equal(st('REQ-ZZZZ'), null)
})

test('Code.gs: acceptRequest returns the real status when it cannot accept', () => {
  const api = load(world())
  const accept = (id: string) => api.post({ action: 'acceptRequest', requestId: id })
  assert.deepEqual(accept('REQ-AAAA'), { ok: true })
  assert.deepEqual(accept('REQ-AAAA'), { ok: true }) // กดซ้ำ
  assert.deepEqual(accept('REQ-OLD1'), { ok: false, status: 'expired' })
  assert.deepEqual(accept('REQ-ORD1'), { ok: false, status: 'ordered' })
  assert.deepEqual(accept('REQ-GONE'), { ok: false, status: 'unavailable' })
  assert.deepEqual(accept('REQ-NOPR'), { ok: false, status: 'new' })
  assert.deepEqual(accept('REQ-ZZZZ'), { ok: false, status: 'unavailable' })
})

test('Code.gs: createRequest validates, dedupes by clientRef, creates tab + folder when missing', () => {
  const w = world()
  delete w.sheets.Requests
  const api = load(w)
  const body = { action: 'createRequest', photos: [{ base64: 'AAA' }, { base64: 'BBB' }], title: 'Hand cream', link: 'javascript:x', country: 'jp', qty: 500, options: '', note: '=HYPERLINK("x")', lineName: 'mai', phone: '081-234-5678', clientRef: 'ref-req-00001' }
  assert.equal(api.post({ ...body, photos: [] }).error, 'invalid')
  assert.equal(api.post({ ...body, photos: Array(6).fill({ base64: 'A' }) }).error, 'invalid')
  assert.equal(api.post({ ...body, title: ' ' }).error, 'invalid')
  const r1 = api.post(body)
  assert.match(String(r1.requestId), /^REQ-[A-Z2-9]{8}$/)
  const sheet = w.sheets.Requests
  const head = sheet.rows[0] as string[]
  const row = sheet.rows[1]
  const col = (k: string) => row[head.indexOf(k)]
  assert.equal(col('link'), '')
  assert.equal(col('qty'), 99)
  assert.equal(col('note'), `'=HYPERLINK("x")`)
  assert.equal(col('phone'), "'0812345678")
  assert.equal(String(col('photoUrls')).split(', ').length, 2)
  assert.deepEqual(w.files.map((f) => f.name), [`${r1.requestId}_1.jpg`, `${r1.requestId}_2.jpg`])
  const r2 = api.post(body)
  assert.equal(r2.requestId, r1.requestId)
  assert.equal(sheet.rows.length, 2)
  // Drive พังทั้งหมด → error ที่บอกให้ส่งทาง LINE
  w.driveBroken = true
  const r3 = api.post({ ...body, clientRef: 'ref-req-00002' })
  assert.equal(r3.error, 'server')
  assert.match(String(r3.message), /LINE/)
})

test('Code.gs: createRequest with several items → one REQ per item, shared contact, one LINE alert, dedupe', () => {
  const w = world()
  w.props.LINE_CHANNEL_TOKEN = 'tok'
  w.props.LINE_ADMIN_TO = 'Uadmin1'
  const api = load(w)
  const item = (title: string, n = 1) => ({ title, photos: Array(n).fill({ base64: 'AAA' }), qty: 2, options: 'M', link: '' })
  const body = { action: 'createRequest', items: [item('HUMAN MADE cap'), item('Montbell socks', 2), item('Ippodo matcha')], country: 'jp', note: 'ด่วน', lineName: 'mai', phone: '0812345678', clientRef: 'ref-multi-0001' }
  // ตรวจทีละชิ้น + จำกัดจำนวน
  assert.match(String(api.post({ ...body, items: [item('a'), { ...item('b'), photos: [] }] }).message), /ชิ้นที่ 2/)
  assert.match(String(api.post({ ...body, items: [item('a'), { ...item(' ') }] }).message), /ชิ้นที่ 2/)
  assert.equal(api.post({ ...body, items: Array(6).fill(item('x')) }).error, 'invalid')
  assert.equal(api.post({ ...body, items: [item('a', 5), item('b', 5), item('c', 1)] }).error, 'invalid') // รูปรวมเกิน 10
  const before = w.sheets.Requests.rows.length
  const r = api.post(body)
  const ids = r.requestIds as string[]
  assert.equal(ids.length, 3)
  assert.equal(r.requestId, ids[0])
  assert.equal(new Set(ids).size, 3)
  const sheet = w.sheets.Requests
  const head = sheet.rows[0] as string[]
  const rows = sheet.rows.slice(before)
  assert.equal(rows.length, 3)
  const col = (row: unknown[], k: string) => row[head.indexOf(k)]
  assert.deepEqual(rows.map((x) => col(x, 'title')), ['HUMAN MADE cap', 'Montbell socks', 'Ippodo matcha'])
  assert.deepEqual(rows.map((x) => col(x, 'lineName')), ['mai', 'mai', 'mai'])
  assert.deepEqual(rows.map((x) => col(x, 'clientRef')), ['ref-multi-0001#1', 'ref-multi-0001#2', 'ref-multi-0001#3'])
  assert.equal(String(col(rows[1], 'photoUrls')).split(', ').length, 2)
  assert.match(String(col(rows[0], 'adminNote')), /ชุดเดียวกัน 1\/3/)
  assert.equal(w.pushes?.length, 1) // แจ้งรวมครั้งเดียว
  ids.forEach((id) => assert.match(w.pushes![0].text, new RegExp(id)))
  assert.equal(w.pushes![0].images.length, 3) // รูปแรกของแต่ละชิ้น
  // กดซ้ำหลังเน็ตหลุด → รหัสเดิมครบทุกชิ้น ไม่สร้างแถวเพิ่ม ไม่แจ้งซ้ำ
  const again = api.post(body)
  assert.deepEqual(again.requestIds, ids)
  assert.equal(sheet.rows.length, before + 3)
  assert.equal(w.pushes?.length, 1)
})

test('Code.gs: onEdit re-quote after expiry starts a new validity window', () => {
  const w = world()
  const api = load(w)
  const sheet = w.sheets.Requests
  const head = sheet.rows[0] as string[]
  const statusCol = head.indexOf('status') + 1
  // REQ-OLD1 แถว 3 หมดอายุแล้ว แอดมินพิมพ์ status = quoted ใหม่
  api.call('onEdit', { range: { getSheet: () => sheet, getRow: () => 3, getLastRow: () => 3, getColumn: () => statusCol, getLastColumn: () => statusCol }, source: { getSheetByName: (n: string) => w.sheets[n] } })
  const exp = sheet.rows[2][head.indexOf('quoteExpiresAt')] as Date
  assert.ok(exp.getTime() > Date.now() + 40 * HOUR)
  assert.equal((api.get({ type: 'request', id: 'REQ-OLD1' }).request as { status: string }).status, 'quoted')
})

test('Code.gs: LINE alert to admin on new order / request, none on retry or when not configured', () => {
  const w = world()
  const api = load(w)
  api.post(order())
  assert.equal(w.pushes, undefined) // ยังไม่ตั้งค่า = ไม่ส่ง ออเดอร์ยังบันทึก
  w.props.LINE_CHANNEL_TOKEN = 'tok'
  w.props.LINE_ADMIN_TO = 'Uadmin1, Uadmin2'
  const r = api.post({ ...order(), clientRef: 'ref-order-0002' })
  assert.equal(w.pushes?.length, 2)
  assert.deepEqual(w.pushes?.map((x) => x.to), ['Uadmin1', 'Uadmin2'])
  assert.equal(w.pushes?.[0].auth, 'Bearer tok')
  assert.match(w.pushes![0].text, new RegExp('ออเดอร์ใหม่ ' + r.orderId))
  assert.doesNotMatch(w.pushes![0].text, /0812345678/) // ไม่ส่งเบอร์ลูกค้า
  assert.equal(w.pushes![0].images.length, 0) // สลิปเป็นข้อมูลการเงิน ไม่เปิดลิงก์ให้ LINE ดึง
  api.post({ ...order(), clientRef: 'ref-order-0002' }) // กดซ้ำ → ไม่แจ้งซ้ำ
  assert.equal(w.pushes?.length, 2)
  const req = api.post({ action: 'createRequest', photos: [{ base64: 'AAA' }], title: 'Hand cream', country: 'jp', qty: 1, lineName: 'mai', phone: '0812345678', clientRef: 'ref-req-notify1' })
  assert.match(w.pushes![2].text, /ฝากหาใหม่/)
  assert.match(w.pushes![2].text, new RegExp(String(req.requestId)))
  assert.equal(w.pushes![2].images.length, 1) // รูปสินค้าที่ลูกค้าแนบ
  // LINE ล่ม → ออเดอร์ยังสำเร็จ
  w.pushStatus = 401
  const r3 = api.post({ ...order(), clientRef: 'ref-order-0003' })
  assert.match(String(r3.orderId), /^HL/)
})

test('slip files are never shared by link; request photos still are', () => {
  const w = world()
  const api = load(w)
  api.post({ action: 'createOrder', customerName: 'ก', customerPhone: '0800000000', items: [{ productId: 'K01', name: 'Sun', price: 590, qty: 1 }], total: 590, slipBase64: 'abc' })
  assert.equal(w.shared?.length ?? 0, 0)
  api.post({ action: 'createRequest', lineName: 'ก', phone: '0800000000', title: 't', photos: [{ base64: 'abc' }] })
  assert.equal(w.shared?.length, 1)
})

test('hourly cap stops floods of orders and requests without saving files', () => {
  const w = world()
  const api = load(w)
  const order = { action: 'createOrder', customerName: 'ก', customerPhone: '0800000000', items: [{ productId: 'K01', name: 'Sun', price: 590, qty: 1 }], total: 590, slipBase64: 'abc' }
  for (let i = 0; i < 40; i++) assert.ok(api.post({ ...order, clientRef: 'order-ref-' + i }).orderId)
  const files = w.files.length
  assert.match(String(api.post(order).message), /LINE/)
  assert.equal(w.files.length, files)
  // กดส่งซ้ำของออเดอร์ที่บันทึกแล้วต้องยังได้รหัสเดิม
  assert.equal(api.post({ ...order, clientRef: 'order-ref-0' }).duplicate, true)

  const request = { action: 'createRequest', lineName: 'ก', phone: '0800000000', title: 't', photos: [{ base64: 'abc' }] }
  for (let i = 0; i < 20; i++) assert.ok(api.post(request).requestId)
  assert.match(String(api.post(request).message), /LINE/)
})
