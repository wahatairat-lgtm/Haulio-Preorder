const SHEET_ID = '1oe2Nj6b0-ylTgyPCEmLgP-95NAI8NA-J_1EiUU2ahEc'
const PRODUCTS_SHEET = 'Products'
const ORDERS_SHEET = 'Orders'
const SETTINGS_SHEET = 'Settings'
const REQUESTS_SHEET = 'Requests'
const SLIP_FOLDER_NAME = 'Haulio Preorder Slips'
const REQUEST_FOLDER_NAME = 'Haulio Preorder Requests'

// หัวตารางแท็บ Requests (docs/photo-request-spec.md ข้อ 3) — ถ้ายังไม่มีแท็บ ระบบสร้างให้ตอนมีคำขอแรก
const REQUEST_HEADERS = [
  'requestId', 'createdAt', 'customerName', 'lineName', 'phone', 'country', 'title', 'link', 'photoUrls',
  'qty', 'options', 'note', 'originPrice', 'weightKg', 'quote', 'quoteExpiresAt', 'status', 'adminNote', 'lineMessage',
]
const REQUEST_STATUSES = ['new', 'quoted', 'accepted', 'ordered', 'unavailable', 'expired']

function doGet(e) {
  const type = e.parameter.type

  if (type === 'products') {
    return jsonResponse(readProducts())
  }
  if (type === 'settings') {
    return jsonResponse(readSettings())
  }
  if (type === 'order') {
    return jsonResponse({ order: findOrder(e.parameter.id) })
  }
  if (type === 'request') {
    return jsonResponse({ request: findRequest(e.parameter.id) })
  }
  return jsonResponse({ error: 'unknown type' })
}

function doPost(e) {
  const body = JSON.parse(e.postData.contents)

  if (body.action === 'createOrder') {
    const orderId = createOrder(body)
    return jsonResponse({ orderId })
  }
  if (body.action === 'createRequest') {
    return jsonResponse(createRequest(body))
  }
  if (body.action === 'acceptRequest') {
    return jsonResponse(acceptRequest(body.requestId))
  }
  return jsonResponse({ error: 'unknown action' })
}

function jsonResponse(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON,
  )
}

function sheetByName(name) {
  return SpreadsheetApp.openById(SHEET_ID).getSheetByName(name)
}

function rowsAsObjects(sheet) {
  const values = sheet.getDataRange().getValues()
  const headers = values[0]
  return values.slice(1).map((row) => {
    const obj = {}
    headers.forEach((h, i) => (obj[h] = row[i]))
    return obj
  })
}

function readProducts() {
  const sheet = sheetByName(PRODUCTS_SHEET)
  return rowsAsObjects(sheet)
    .filter((p) => p.id)
    .map((p) => ({
      id: String(p.id),
      name: p.name,
      category: p.category,
      brand: p.brand || '',
      type: p.type || '',
      price: Number(p.price),
      imageUrl: p.imageUrl,
      description: p.description || '',
      deadline: p.deadline || '',
      variants: p.variants
        ? String(p.variants)
            .split(',')
            .map((v) => v.trim())
            .filter(Boolean)
        : [],
      available: String(p.available).toUpperCase() === 'TRUE',
    }))
}

function settingsMap(spreadsheet) {
  const ss = spreadsheet || SpreadsheetApp.openById(SHEET_ID)
  const sheet = ss.getSheetByName(SETTINGS_SHEET)
  const map = {}
  if (!sheet) return map
  sheet
    .getDataRange()
    .getValues()
    .slice(1)
    .forEach((row) => {
      if (row[0] !== '') map[String(row[0]).trim()] = row[1]
    })
  return map
}

// key ที่แอปใช้คำนวณราคา (หน้า /calc) — ส่งค่าดิบไป แอปแปลงเองพร้อมค่าเริ่มต้น (src/lib/pricing.ts)
const PRICING_KEYS = [
  'fxBuffer', 'rate_kr', 'rate_jp', 'shipPerKg_kr', 'shipPerKg_jp', 'packFee',
  'markupCatalog', 'markupRequest', 'minProfitCatalog', 'minProfitRequest', 'quoteValidHours',
]

function readSettings() {
  const map = settingsMap()
  const pricing = {}
  PRICING_KEYS.forEach((k) => {
    if (map[k] !== undefined && map[k] !== '') pricing[k] = map[k]
  })

  return {
    bank: {
      bankName: map.bankName || '',
      accountName: map.accountName || '',
      accountNumber: map.accountNumber || '',
      promptpay: map.promptpay || '',
    },
    schedule: {
      kr: { openRange: map.kr_openRange || '', shipDate: map.kr_shipDate || '' },
      jp: { openRange: map.jp_openRange || '', shipDate: map.jp_shipDate || '' },
    },
    pricing: pricing,
    lineOaUrl: map.lineOaUrl || '',
  }
}

function findOrder(orderId) {
  const sheet = sheetByName(ORDERS_SHEET)
  const match = rowsAsObjects(sheet).find((o) => String(o.orderId) === orderId)
  if (!match) return null

  return {
    id: match.orderId,
    customerName: match.customerName,
    customerPhone: match.customerPhone,
    lineId: match.lineId || '',
    address: match.address,
    note: match.note,
    items: JSON.parse(match.itemsJson || '[]'),
    total: Number(match.total),
    slipUrl: match.slipUrl,
    status: match.status,
    createdAt: match.createdAt,
  }
}

function createOrder(body) {
  const orderId = 'HL' + Utilities.getUuid().slice(0, 8).toUpperCase()
  const slipUrl = saveSlipImage(body.slipBase64, body.slipFileName, orderId)

  const sheet = sheetByName(ORDERS_SHEET)
  sheet.appendRow([
    orderId,
    new Date(),
    body.customerName,
    body.customerPhone,
    body.address,
    body.note || '',
    JSON.stringify(body.items),
    body.total,
    slipUrl,
    'pending',
    body.lineId || '',
  ])

  // ของฝากหาที่อยู่ในออเดอร์นี้ → สถานะ ordered + จดเลขออเดอร์ไว้ใน adminNote
  ;(body.items || []).forEach((item) => {
    if (item.requestId) markRequestOrdered(String(item.requestId), orderId)
  })

  return orderId
}

function saveSlipImage(base64, fileName, orderId) {
  const folders = DriveApp.getFoldersByName(SLIP_FOLDER_NAME)
  const folder = folders.hasNext() ? folders.next() : DriveApp.createFolder(SLIP_FOLDER_NAME)

  const bytes = Utilities.base64Decode(base64)
  const ext = (fileName || '').split('.').pop().toLowerCase()
  const mimeType = ext === 'png' ? 'image/png' : 'image/jpeg'
  const blob = Utilities.newBlob(bytes, mimeType, `${orderId}_${fileName || 'slip.jpg'}`)

  const file = folder.createFile(blob)
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW)
  return `https://drive.google.com/uc?id=${file.getId()}`
}

// ───────────────────────────── สูตรราคา ─────────────────────────────
// สำเนาของ src/lib/pricing.ts (quotePrice) — แก้ที่หนึ่งต้องแก้อีกที่ให้ตรงกัน
// pricing.test.ts รันฟังก์ชันในไฟล์นี้เทียบกับตัวอย่างในสเปก (590 / 1,990)

const PRICING_DEFAULTS = {
  fxBuffer: 0.05,
  rate_kr: 0.0247,
  rate_jp: 0.2137,
  shipPerKg_kr: 400,
  shipPerKg_jp: 450,
  packFee: 15,
  markupCatalog: 0.3,
  markupRequest: 0.35,
  minProfitCatalog: 80,
  minProfitRequest: 120,
  quoteValidHours: 48,
}
const MIN_WEIGHT_KG = 0.1

function settingNumber(value, fallback) {
  if (typeof value === 'number') return isFinite(value) ? value : fallback
  if (typeof value !== 'string') return fallback
  const s = value.trim()
  if (!s || s.replace(/[^\d]/g, '') === '') return fallback
  const n = Number(s.replace(/[^\d.\-]/g, ''))
  if (!isFinite(n)) return fallback
  return /%$/.test(s) ? n / 100 : n
}

function haulioPricing(map) {
  const out = {}
  Object.keys(PRICING_DEFAULTS).forEach((k) => {
    out[k] = settingNumber((map || {})[k], PRICING_DEFAULTS[k])
  })
  return out
}

function roundUpTo90(x) {
  return Math.max(90, Math.ceil((x - 90) / 100) * 100 + 90)
}

/** ราคาขายต่อชิ้น (บาท ลงท้าย 90) — kind: 'catalog' | 'request' */
function haulioQuote(originPrice, weightKg, country, kind, pricing) {
  const p = pricing || haulioPricing({})
  const c = String(country).trim().toLowerCase() === 'jp' ? 'jp' : 'kr'
  const isRequest = kind !== 'catalog'
  const shopRate = p['rate_' + c] * (1 + p.fxBuffer)
  const goodsCost = Number(originPrice) * shopRate
  const shipping = Math.max(MIN_WEIGHT_KG, Number(weightKg) || 0) * p['shipPerKg_' + c]
  const totalCost = goodsCost + shipping + p.packFee
  const markup = isRequest ? p.markupRequest : p.markupCatalog
  const minProfit = isRequest ? p.minProfitRequest : p.minProfitCatalog
  return roundUpTo90(Math.max(totalCost * (1 + markup), totalCost + minProfit))
}

/**
 * ใช้เป็นสูตรในชีตได้: =HAULIO_QUOTE(ราคาต้นทาง, น้ำหนักkg, "kr"|"jp", "request"|"catalog")
 * อ่านค่าจากแท็บ Settings ของไฟล์นี้
 * @customfunction
 */
function HAULIO_QUOTE(originPrice, weightKg, country, kind) {
  if (originPrice === '' || originPrice === null || originPrice === undefined) return ''
  const pricing = haulioPricing(settingsMap(SpreadsheetApp.getActiveSpreadsheet()))
  return haulioQuote(originPrice, weightKg, country || 'kr', kind || 'request', pricing)
}

const COUNTRY_TH = { kr: 'เกาหลี', jp: 'ญี่ปุ่น' }

/** สำเนาของ quoteLineMessage ใน src/lib/pricing.ts */
function haulioLineMessage(q) {
  const country = q.country === 'jp' ? 'jp' : 'kr'
  const qty = Number(q.qty) || 1
  const price = Number(q.price)
  const lines = [
    'สวัสดีค่ะ แจ้งราคาฝากหา' + (q.requestId ? ' ' + q.requestId : '') + ' 🛍️',
    q.title + ' (' + COUNTRY_TH[country] + ')' + (q.options ? ' – ' + q.options : ''),
    'ราคา ' + price.toLocaleString('en-US') + ' บาท/ชิ้น × ' + qty + ' = ' + (price * qty).toLocaleString('en-US') + ' บาท',
    'รวมค่าส่งจาก' + COUNTRY_TH[country] + 'ถึงไทยแล้ว',
  ]
  if (q.expiresAt) lines.push('ราคานี้ใช้ได้ถึง ' + q.expiresAt)
  if (q.trackUrl) lines.push('กดยืนยันสั่งได้ที่ ' + q.trackUrl)
  return lines.join('\n')
}

// ───────────────────────────── ฝากหา (Requests) ─────────────────────────────

function requestsSheet(spreadsheet) {
  const ss = spreadsheet || SpreadsheetApp.openById(SHEET_ID)
  let sheet = ss.getSheetByName(REQUESTS_SHEET)
  if (!sheet) {
    sheet = ss.insertSheet(REQUESTS_SHEET)
    sheet.appendRow(REQUEST_HEADERS)
    sheet.setFrozenRows(1)
  }
  return sheet
}

/** index คอลัมน์ (0-based) ตามหัวตารางจริงในชีต — แอดมินสลับคอลัมน์ได้ ขอแค่ชื่อหัวตรง */
function headerIndex(sheet) {
  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0]
  const idx = {}
  headers.forEach((h, i) => (idx[String(h).trim()] = i))
  return idx
}

const REQUEST_ID_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789' // ไม่มี 0/O/1/I/L ที่อ่านสับสน

function newRequestId(existing) {
  for (let attempt = 0; attempt < 20; attempt++) {
    let id = 'REQ-'
    for (let i = 0; i < 4; i++) id += REQUEST_ID_ALPHABET[Math.floor(Math.random() * REQUEST_ID_ALPHABET.length)]
    if (!existing[id]) return id
  }
  throw new Error('cannot allocate request id')
}

function createRequest(body) {
  const photos = (body.photos || []).slice(0, 5)
  if (photos.length === 0) return { error: 'ต้องแนบรูปอย่างน้อย 1 รูป' }

  const lock = LockService.getScriptLock()
  lock.waitLock(20000)
  try {
    const sheet = requestsSheet()
    const idx = headerIndex(sheet)
    const existing = {}
    if (sheet.getLastRow() > 1) {
      sheet
        .getRange(2, idx.requestId + 1, sheet.getLastRow() - 1, 1)
        .getValues()
        .forEach((r) => (existing[r[0]] = true))
    }
    const requestId = newRequestId(existing)
    const photoUrls = photos.map((p, i) => saveRequestPhoto(p.base64, requestId, i + 1))

    const values = {
      requestId: requestId,
      createdAt: new Date(),
      customerName: body.customerName || '',
      lineName: body.lineName || '',
      phone: "'" + String(body.phone || ''), // ' นำหน้า ให้ชีตเก็บเลข 0 ตัวแรกไว้
      country: body.country === 'jp' ? 'jp' : 'kr',
      title: body.title || '',
      link: body.link || '',
      photoUrls: photoUrls.join(', '),
      qty: Math.max(1, Number(body.qty) || 1),
      options: body.options || '',
      note: body.note || '',
      status: 'new',
    }
    const row = new Array(sheet.getLastColumn()).fill('')
    Object.keys(values).forEach((k) => {
      if (idx[k] !== undefined) row[idx[k]] = values[k]
    })
    sheet.appendRow(row)
    return { requestId: requestId }
  } finally {
    lock.releaseLock()
  }
}

function saveRequestPhoto(base64, requestId, n) {
  const folders = DriveApp.getFoldersByName(REQUEST_FOLDER_NAME)
  const folder = folders.hasNext() ? folders.next() : DriveApp.createFolder(REQUEST_FOLDER_NAME)
  const blob = Utilities.newBlob(Utilities.base64Decode(base64), 'image/jpeg', requestId + '_' + n + '.jpg')
  const file = folder.createFile(blob)
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW)
  // ลิงก์ thumbnail เปิดเป็นรูปใน <img> ได้เสถียรกว่า uc?id=
  return 'https://drive.google.com/thumbnail?id=' + file.getId() + '&sz=w1600'
}

function findRequestRow(sheet, idx, requestId) {
  if (sheet.getLastRow() < 2) return -1
  const ids = sheet.getRange(2, idx.requestId + 1, sheet.getLastRow() - 1, 1).getValues()
  for (let i = 0; i < ids.length; i++) {
    if (String(ids[i][0]).trim().toUpperCase() === String(requestId).trim().toUpperCase()) return i + 2
  }
  return -1
}

function isExpired(status, expiresAt) {
  return status === 'quoted' && expiresAt instanceof Date && expiresAt.getTime() < Date.now()
}

/** ข้อมูลที่ลูกค้าเห็น — ไม่ส่งเบอร์/ชื่อ LINE/ต้นทุน/โน้ตแอดมินออกไป */
function findRequest(requestId) {
  if (!requestId) return null
  const sheet = requestsSheet()
  const idx = headerIndex(sheet)
  const rowNum = findRequestRow(sheet, idx, requestId)
  if (rowNum < 0) return null
  const r = sheet.getRange(rowNum, 1, 1, sheet.getLastColumn()).getValues()[0]
  const get = (k) => (idx[k] === undefined ? '' : r[idx[k]])

  let status = String(get('status') || 'new').trim()
  if (REQUEST_STATUSES.indexOf(status) < 0) status = 'new'
  const expiresAt = get('quoteExpiresAt')
  if (isExpired(status, expiresAt)) status = 'expired'
  const quote = Number(get('quote'))

  return {
    id: String(get('requestId')),
    createdAt: get('createdAt'),
    country: get('country') === 'jp' ? 'jp' : 'kr',
    title: get('title'),
    link: get('link'),
    photoUrls: String(get('photoUrls') || '')
      .split(',')
      .map((u) => u.trim())
      .filter(Boolean),
    qty: Number(get('qty')) || 1,
    options: get('options'),
    note: get('note'),
    quote: quote > 0 && status !== 'new' ? quote : null,
    quoteExpiresAt: expiresAt instanceof Date ? expiresAt.toISOString() : '',
    status: status,
  }
}

/** ลูกค้ากด "ยืนยันสั่ง" → accepted (เฉพาะใบเสนอราคาที่ยังไม่หมดอายุ) */
function acceptRequest(requestId) {
  const sheet = requestsSheet()
  const idx = headerIndex(sheet)
  const rowNum = findRequestRow(sheet, idx, requestId)
  if (rowNum < 0) return { ok: false, error: 'not found' }
  const statusCell = sheet.getRange(rowNum, idx.status + 1)
  const status = String(statusCell.getValue()).trim()
  const expiresAt = sheet.getRange(rowNum, idx.quoteExpiresAt + 1).getValue()
  if (status === 'accepted') return { ok: true }
  if (status !== 'quoted' || isExpired(status, expiresAt)) return { ok: false, error: 'not quoted' }
  statusCell.setValue('accepted')
  return { ok: true }
}

function markRequestOrdered(requestId, orderId) {
  const sheet = requestsSheet()
  const idx = headerIndex(sheet)
  const rowNum = findRequestRow(sheet, idx, requestId)
  if (rowNum < 0) return
  sheet.getRange(rowNum, idx.status + 1).setValue('ordered')
  if (idx.adminNote !== undefined) {
    const cell = sheet.getRange(rowNum, idx.adminNote + 1)
    const prev = String(cell.getValue() || '')
    cell.setValue((prev ? prev + ' | ' : '') + 'order ' + orderId)
  }
}

function formatThaiDate(d) {
  return Utilities.formatDate(d, 'Asia/Bangkok', 'd/M/yyyy HH:mm') + ' น.'
}

/**
 * คำนวณช่อง quote / quoteExpiresAt / lineMessage ของแถวเดียว
 * - มี originPrice → quote ตามสูตร (ถ้าแอดมินพิมพ์ quote เองไว้แล้วและไม่ได้แก้ราคาต้นทาง/น้ำหนัก จะไม่ทับ)
 * - status = quoted และยังไม่มีวันหมดอายุ → ตอนนี้ + quoteValidHours
 * - มี quote → เติมข้อความ lineMessage ให้ copy ไปส่งใน LINE
 */
function refreshRequestRow(sheet, rowNum, pricing, siteUrl, forceQuote) {
  const idx = headerIndex(sheet)
  const range = sheet.getRange(rowNum, 1, 1, sheet.getLastColumn())
  const r = range.getValues()[0]
  const get = (k) => (idx[k] === undefined ? '' : r[idx[k]])
  const set = (k, v) => {
    if (idx[k] !== undefined) sheet.getRange(rowNum, idx[k] + 1).setValue(v)
  }
  if (!get('requestId')) return

  let quote = Number(get('quote')) || 0
  if (get('originPrice') !== '' && (forceQuote || !quote)) {
    quote = haulioQuote(get('originPrice'), get('weightKg'), get('country'), 'request', pricing)
    set('quote', quote)
  }

  let expiresAt = get('quoteExpiresAt')
  if (String(get('status')).trim() === 'quoted' && !(expiresAt instanceof Date)) {
    expiresAt = new Date(Date.now() + pricing.quoteValidHours * 3600 * 1000)
    set('quoteExpiresAt', expiresAt)
  }

  if (quote > 0) {
    set(
      'lineMessage',
      haulioLineMessage({
        requestId: get('requestId'),
        title: get('title'),
        country: get('country'),
        qty: get('qty'),
        options: get('options'),
        price: quote,
        expiresAt: expiresAt instanceof Date ? formatThaiDate(expiresAt) : '',
        trackUrl: siteUrl ? String(siteUrl).replace(/\/?$/, '/') + '#/request/' + get('requestId') : '',
      }),
    )
  }
}

/** simple trigger: แก้แท็บ Requests แล้วคำนวณราคา/วันหมดอายุ/ข้อความ LINE ให้ทันที */
function onEdit(e) {
  const sheet = e.range.getSheet()
  if (sheet.getName() !== REQUESTS_SHEET || e.range.getRow() < 2) return
  const idx = headerIndex(sheet)
  const editedCols = []
  for (let c = e.range.getColumn(); c <= e.range.getLastColumn(); c++) editedCols.push(c - 1)
  const priceInputs = ['originPrice', 'weightKg', 'country'].map((k) => idx[k])
  const forceQuote = editedCols.some((c) => priceInputs.indexOf(c) >= 0)

  const settings = settingsMap(e.source)
  const pricing = haulioPricing(settings)
  for (let row = e.range.getRow(); row <= e.range.getLastRow(); row++) {
    refreshRequestRow(sheet, row, pricing, settings.siteUrl, forceQuote)
  }
}

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('Haulio')
    .addItem('คำนวณราคาฝากหาใหม่ทั้งแท็บ', 'recalcAllRequests')
    .addToUi()
}

/** เมนู Haulio → คำนวณใหม่ทุกแถว (ใช้หลังเปลี่ยนเรท/ค่าส่งใน Settings) — แถวที่ยังไม่ quoted เท่านั้นที่ราคาเปลี่ยน */
function recalcAllRequests() {
  const ss = SpreadsheetApp.getActiveSpreadsheet() || SpreadsheetApp.openById(SHEET_ID)
  const sheet = requestsSheet(ss)
  const idx = headerIndex(sheet)
  const settings = settingsMap(ss)
  const pricing = haulioPricing(settings)
  for (let row = 2; row <= sheet.getLastRow(); row++) {
    const status = String(sheet.getRange(row, idx.status + 1).getValue()).trim()
    refreshRequestRow(sheet, row, pricing, settings.siteUrl, status === 'new' || status === '')
  }
}
