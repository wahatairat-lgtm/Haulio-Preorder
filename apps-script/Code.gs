const SHEET_ID = '1oe2Nj6b0-ylTgyPCEmLgP-95NAI8NA-J_1EiUU2ahEc'
const PRODUCTS_SHEET = 'Products'
const ORDERS_SHEET = 'Orders'
const SETTINGS_SHEET = 'Settings'
const REQUESTS_SHEET = 'Requests'
const SLIP_FOLDER_NAME = 'Haulio Preorder Slips'
const REQUEST_FOLDER_NAME = 'Haulio Preorder Requests'

// หัวตารางแท็บ Requests (docs/photo-request-spec.md ข้อ 3) — ถ้ายังไม่มีแท็บ ระบบสร้างให้ตอนมีคำขอแรก
// clientRef = รหัสอ้างอิงจากเบราว์เซอร์ กันสร้างคำขอซ้ำเมื่อลูกค้ากดส่งซ้ำหลังเน็ตหลุด (ระบบเติมคอลัมน์ให้เองถ้ายังไม่มี)
const REQUEST_HEADERS = [
  'requestId', 'createdAt', 'customerName', 'lineName', 'phone', 'country', 'title', 'link', 'photoUrls',
  'qty', 'options', 'note', 'originPrice', 'weightKg', 'quote', 'quoteExpiresAt', 'status', 'adminNote', 'lineMessage',
  'clientRef', 'ref', 'refFirst', 'utmSource', 'utmMedium', 'utmCampaign', 'utmContent',
]
const REQUEST_STATUSES = ['new', 'quoted', 'accepted', 'ordered', 'unavailable', 'expired']

// แท็บ Orders: 11 คอลัมน์แรกเขียนตามตำแหน่งเดิม (ห้ามสลับ) — 2 คอลัมน์หลังระบบเติมหัวให้เองถ้ายังไม่มี
//   clientRef = กันออเดอร์ซ้ำ · flags = เรื่องที่แอดมินต้องตรวจ (ราคาไม่ตรง / สินค้าหมด / ฝากหาหมดอายุ / สลิปอัปโหลดไม่ได้)
//   (คอลัมน์หลังจากนี้ระบบเติมหัวให้เองเช่นกัน ดู ORDER_EXTRA_HEADERS)
const ORDER_LEGACY_HEADERS = [
  'orderId', 'createdAt', 'customerName', 'customerPhone', 'address', 'note', 'itemsJson', 'total', 'slipUrl', 'status', 'lineId',
]
// trackingNo = เลขพัสดุ (แอดมินกรอก, ลูกค้าเห็นที่ #/track) · adminNote = โน้ตภายใน (คืนเงินรายการ/ส่งช้า ฯลฯ — ลูกค้าไม่เห็น)
// ref ... utmContent = ลูกค้ามาจากลิงก์ไหน (marketing/growth/measurement.md ข้อ 5)
const ATTR_KEYS = ['ref', 'refFirst', 'utmSource', 'utmMedium', 'utmCampaign', 'utmContent']
const ORDER_EXTRA_HEADERS = ['clientRef', 'flags', 'trackingNo', 'adminNote'].concat(ATTR_KEYS)

/** ทำความสะอาดซ้ำฝั่งเซิร์ฟเวอร์ — regex เดียวกับ src/lib/attribution.ts */
function cleanAttr(v) {
  return String(v || '').toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 40)
}

const MAX_PHOTOS = 5
const MAX_PHOTO_BASE64 = 2800000 // ≈ 2 MB ต่อรูป (แอปบีบเหลือ ≤ 1 MB แล้ว — กันคนยิง API ตรง)
const MAX_SLIP_BASE64 = 8000000
const MAX_ORDER_LINES = 50
const LOCK_WAIT_MS = 25000
// เพดานต่อชั่วโมง กันคนยิง API รัวๆ จน Drive เต็ม / โควตา LINE หมด (เป็นเพดานรวมทั้งร้าน เพราะ Apps Script ไม่เห็น IP)
const MAX_ORDERS_PER_HOUR = 40
const MAX_REQUESTS_PER_HOUR = 20

function doGet(e) {
  try {
    const p = (e && e.parameter) || {}
    const type = p.type

    if (type === 'products') {
      return jsonResponse(readProducts())
    }
    if (type === 'settings') {
      return jsonResponse(readSettings())
    }
    if (type === 'order') {
      return jsonResponse({ order: findOrder(p.id) })
    }
    if (type === 'request') {
      return jsonResponse({ request: findRequest(p.id) })
    }
    return jsonResponse({ error: 'unknown type' })
  } catch (err) {
    return serverError(err)
  }
}

function doPost(e) {
  let body
  try {
    body = JSON.parse((e && e.postData && e.postData.contents) || '')
  } catch (err) {
    return jsonResponse({ error: 'invalid', message: 'ข้อมูลที่ส่งมาไม่ถูกต้อง ลองรีเฟรชหน้าแล้วส่งใหม่' })
  }
  try {
    if (body.action === 'createOrder') {
      return jsonResponse(createOrder(body))
    }
    if (body.action === 'createRequest') {
      return jsonResponse(createRequest(body))
    }
    if (body.action === 'acceptRequest') {
      return jsonResponse(acceptRequest(body.requestId))
    }
    return jsonResponse({ error: 'unknown action' })
  } catch (err) {
    return serverError(err)
  }
}

/** สคริปต์พังกลางทาง → ตอบ JSON (ไม่ใช่หน้า HTML ของ Google) ให้แอปแสดงข้อความภาษาไทยได้ · ดู log ที่ Executions */
function serverError(err) {
  if (err && err.haulioBusy) return jsonResponse({ error: 'busy' })
  console.error(err && err.stack ? err.stack : err)
  return jsonResponse({ error: 'server', message: 'ระบบร้านขัดข้องชั่วคราว ลองอีกครั้งในอีกสักครู่' })
}

/** นับจำนวนครั้งในชั่วโมงนี้ · เกินเพดาน → true · cache ใช้ไม่ได้ → ปล่อยผ่าน (ไม่ให้ลูกค้าจริงสั่งไม่ได้) */
function overHourlyLimit(kind, max) {
  try {
    const cache = CacheService.getScriptCache()
    const key = 'rate:' + kind + ':' + Math.floor(Date.now() / 3600000)
    const used = Number(cache.get(key)) || 0
    if (used >= max) return true
    cache.put(key, String(used + 1), 3600)
  } catch (err) {
    console.error('rate limit unavailable', err)
  }
  return false
}

function invalid(message) {
  return { error: 'invalid', message: message }
}

/** ค่าวันที่จากชีต (ไม่ใช้ instanceof — ปลอดภัยข้าม context) */
function isDate(v) {
  return Boolean(v) && typeof v === 'object' && typeof v.getTime === 'function' && !isNaN(v.getTime())
}

function jsonResponse(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON,
  )
}

/** ทำงานที่อ่าน-แล้ว-เขียนชีต ทีละคำขอ (ลูกค้าสั่งพร้อมกัน / สร้างรหัสไม่ซ้ำ) — รอไม่ได้ → { error: 'busy' } */
function withLock(fn) {
  const lock = LockService.getScriptLock()
  if (!lock.tryLock(LOCK_WAIT_MS)) {
    const busy = new Error('busy')
    busy.haulioBusy = true
    throw busy
  }
  try {
    return fn()
  } finally {
    SpreadsheetApp.flush()
    lock.releaseLock()
  }
}

/** ข้อความสั้นๆ จากลูกค้า: ตัดช่องว่าง จำกัดความยาว และกันสูตรชีต (=, +, -, @ นำหน้า) */
function cleanText(value, maxLen) {
  let s = String(value === undefined || value === null ? '' : value).trim()
  if (maxLen && s.length > maxLen) s = s.slice(0, maxLen)
  if (/^[=+\-@]/.test(s)) s = "'" + s
  return s
}

/** ข้อความที่เก็บใน JSON (itemsJson) — ไม่ต้องกันสูตรชีต */
function plainText(value, maxLen) {
  return String(value === undefined || value === null ? '' : value).trim().slice(0, maxLen)
}

function cleanRef(value) {
  const s = String(value || '').trim()
  return /^[A-Za-z0-9-]{8,64}$/.test(s) ? s : ''
}

/** โฟลเดอร์ Drive ตามชื่อ — ข้ามโฟลเดอร์ในถังขยะ, ไม่มี/ถูกลบ → สร้างใหม่ · จำ id ไว้ใน Script Properties */
function driveFolder(name) {
  const props = PropertiesService.getScriptProperties()
  const key = 'folder:' + name
  const savedId = props.getProperty(key)
  if (savedId) {
    try {
      const f = DriveApp.getFolderById(savedId)
      if (!f.isTrashed()) return f
    } catch (err) {
      // ถูกลบถาวร/ไม่มีสิทธิ์ → หาใหม่
    }
  }
  const it = DriveApp.getFoldersByName(name)
  let folder = null
  while (it.hasNext()) {
    const f = it.next()
    if (!f.isTrashed()) {
      folder = f
      break
    }
  }
  if (!folder) folder = DriveApp.createFolder(name)
  props.setProperty(key, folder.getId())
  return folder
}

/** เติมหัวคอลัมน์ที่ขาด (ต่อท้าย) แล้วคืน index ตามหัวจริง */
function ensureHeaders(sheet, names) {
  const width = Math.max(sheet.getLastColumn(), 1)
  const headers = sheet.getRange(1, 1, 1, width).getValues()[0].map((h) => String(h).trim())
  let next = headers.length
  while (next > 0 && headers[next - 1] === '') next--
  names.forEach((n) => {
    if (headers.indexOf(n) < 0) {
      sheet.getRange(1, next + 1).setValue(n)
      headers[next] = n
      next++
    }
  })
  const idx = {}
  headers.forEach((h, i) => {
    if (h) idx[h] = i
  })
  return idx
}

/** หาแถวที่ clientRef ตรง (ดูเฉพาะ 300 แถวล่าสุด — กดซ้ำเกิดภายในไม่กี่นาที) → ค่าในคอลัมน์ idCol */
function findByClientRef(sheet, refCol, idCol, ref) {
  if (!ref || refCol === undefined) return ''
  const last = sheet.getLastRow()
  if (last < 2) return ''
  const start = Math.max(2, last - 299)
  const width = Math.max(refCol, idCol) + 1
  const rows = sheet.getRange(start, 1, last - start + 1, width).getValues()
  for (let i = rows.length - 1; i >= 0; i--) {
    if (String(rows[i][refCol]) === ref) return String(rows[i][idCol])
  }
  return ''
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

const CATEGORY_ALIASES = { kr: 'kr', korea: 'kr', 'เกาหลี': 'kr', jp: 'jp', japan: 'jp', 'ญี่ปุ่น': 'jp' }

function readProducts() {
  const sheet = sheetByName(PRODUCTS_SHEET)
  if (!sheet) return []
  return rowsAsObjects(sheet)
    .filter((p) => p.id !== '' && p.id !== null && p.id !== undefined)
    .map((p) => {
      const price = Number(p.price)
      const category = CATEGORY_ALIASES[String(p.category).trim().toLowerCase()] || ''
      return {
        id: String(p.id).trim(),
        name: String(p.name || ''),
        category: category || 'kr',
        brand: p.brand || '',
        type: p.type || '',
        price: price,
        imageUrl: p.imageUrl || '',
        description: p.description || '',
        // วันที่ในชีตเป็น Date → yyyy-MM-dd เวลาไทย (แอปเทียบกับวันนี้เพื่อปิดรับ)
        deadline:
          isDate(p.deadline) ? Utilities.formatDate(p.deadline, 'Asia/Bangkok', 'yyyy-MM-dd') : String(p.deadline || ''),
        variants: p.variants
          ? String(p.variants)
              .split(',')
              .map((v) => v.trim())
              .filter(Boolean)
          : [],
        // ราคาเสีย/ไม่มีประเทศ → ซ่อนปุ่มสั่ง ไม่ให้ขายราคา 0
        available: String(p.available).trim().toUpperCase() === 'TRUE' && isFinite(price) && price > 0 && Boolean(category),
      }
    })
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

/** ข้อมูลออเดอร์ที่คนมีรหัสเห็นได้ — ไม่ส่งที่อยู่/เบอร์เต็มออกไป (รหัสออเดอร์เดาได้ไม่ยากนัก) */
function findOrder(orderId) {
  const id = String(orderId || '').trim().toUpperCase()
  if (!id) return null
  const sheet = sheetByName(ORDERS_SHEET)
  if (!sheet) return null
  const match = rowsAsObjects(sheet).find((o) => String(o.orderId).trim().toUpperCase() === id)
  if (!match) return null
  let items = []
  try {
    items = JSON.parse(match.itemsJson || '[]')
  } catch (err) {
    items = []
  }
  const phone = String(match.customerPhone || '').replace(/\D/g, '')

  return {
    id: String(match.orderId),
    customerName: String(match.customerName || '').split(' ')[0],
    customerPhone: phone ? '••••••' + phone.slice(-4) : '',
    lineId: '',
    address: '',
    note: '',
    items: items,
    total: Number(match.total),
    slipUrl: '',
    status: String(match.status || 'pending').trim(),
    createdAt: match.createdAt,
    trackingNo: String(match.trackingNo || '').trim(),
  }
}

/**
 * สร้างออเดอร์ — ลูกค้าโอนเงินแล้ว จึง "ไม่ปฏิเสธ" เรื่องที่ตรวจทีหลังได้ (ราคาไม่ตรง/สินค้าหมด/ฝากหาหมดอายุ/สลิปเก็บไม่ได้)
 * แต่บันทึกไว้ในคอลัมน์ flags ให้แอดมินตรวจ · ปฏิเสธเฉพาะข้อมูลที่ใช้ไม่ได้จริง (ตะกร้าว่าง ไม่มีสลิป ไม่มีชื่อ/เบอร์)
 */
function createOrder(body) {
  const items = Array.isArray(body.items) ? body.items : []
  if (items.length === 0) return invalid('ตะกร้าว่าง กลับไปเลือกสินค้าก่อน')
  if (items.length > MAX_ORDER_LINES) return invalid('สินค้าในตะกร้าเยอะเกินไป แยกเป็นหลายออเดอร์')
  if (!String(body.customerName || '').trim() || !String(body.customerPhone || '').trim()) {
    return invalid('กรอกชื่อและเบอร์โทรศัพท์ก่อนยืนยัน')
  }
  const slipBase64 = String(body.slipBase64 || '')
  if (!slipBase64) return invalid('แนบรูปสลิปโอนเงินก่อนยืนยัน')
  if (slipBase64.length > MAX_SLIP_BASE64) return invalid('รูปสลิปใหญ่เกินไป ลองแคปหน้าจอสลิปแล้วแนบใหม่')
  const clientRef = cleanRef(body.clientRef)

  const cleanItems = items.map((i) => ({
    productId: plainText(i.productId, 40),
    name: plainText(i.name, 200),
    price: Number(i.price) || 0,
    imageUrl: String(i.imageUrl || '').slice(0, 500),
    qty: Math.min(99, Math.max(1, Math.floor(Number(i.qty)) || 1)),
    variant: i.variant ? plainText(i.variant, 100) : undefined,
    requestId: i.requestId ? String(i.requestId).trim().toUpperCase() : undefined,
    category: i.category === 'jp' || i.category === 'kr' ? i.category : undefined,
  }))

  // กดซ้ำ (เน็ตหลุดหลังส่ง) → คืนออเดอร์เดิม ก่อนเปลืองเวลาอัปโหลดสลิปซ้ำ
  if (clientRef) {
    const sheet = sheetByName(ORDERS_SHEET)
    const existing = findByClientRef(sheet, headerIndex(sheet).clientRef, 0, clientRef)
    if (existing) return { orderId: existing, duplicate: true }
  }

  if (overHourlyLimit('order', MAX_ORDERS_PER_HOUR)) {
    return invalid('ตอนนี้มีคำสั่งซื้อเข้ามามากผิดปกติ ถ้าโอนเงินแล้ว ส่งสลิปทาง LINE OA ของร้านได้เลย')
  }

  const orderId = 'HL' + Utilities.getUuid().replace(/-/g, '').slice(0, 8).toUpperCase()
  const flags = []
  let slipUrl = ''
  let slipFile = null
  try {
    slipFile = saveSlipImage(slipBase64, body.slipFileName, orderId)
    slipUrl = 'https://drive.google.com/uc?id=' + slipFile.getId()
  } catch (err) {
    console.error('slip upload failed', orderId, err)
    flags.push('สลิปอัปโหลดไม่สำเร็จ — ขอสลิปทาง LINE')
  }

  const result = withLock(() => {
    const sheet = sheetByName(ORDERS_SHEET)
    const idx = ensureOrderHeaders(sheet)
    // เช็คซ้ำอีกรอบใน lock: คำขอซ้ำ 2 อันที่มาพร้อมกัน
    const existing = clientRef ? findByClientRef(sheet, idx.clientRef, 0, clientRef) : ''
    if (existing) {
      if (slipFile) slipFile.setTrashed(true)
      return { orderId: existing, duplicate: true }
    }

    checkOrderItems(cleanItems, Number(body.total), flags)

    const row = new Array(Math.max(sheet.getLastColumn(), ORDER_LEGACY_HEADERS.length)).fill('')
    ;[
      orderId,
      new Date(),
      cleanText(body.customerName, 100),
      "'" + String(body.customerPhone || '').replace(/[^\d+]/g, '').slice(0, 16), // ' นำหน้า ให้ชีตเก็บเลข 0 ตัวแรก
      cleanText(body.address, 500),
      cleanText(body.note, 500),
      JSON.stringify(cleanItems),
      Number(body.total) || 0,
      slipUrl,
      'pending',
      cleanText(body.lineId, 60),
    ].forEach((v, i) => (row[i] = v))
    if (idx.clientRef !== undefined) row[idx.clientRef] = clientRef
    if (idx.flags !== undefined) row[idx.flags] = flags.join(' | ')
    ATTR_KEYS.forEach((k) => {
      if (idx[k] !== undefined) row[idx[k]] = cleanAttr(body[k])
    })
    sheet.appendRow(row)

    // ของฝากหาที่อยู่ในออเดอร์นี้ → สถานะ ordered + จดเลขออเดอร์ไว้ใน adminNote
    cleanItems.forEach((item) => {
      if (item.requestId) markRequestOrdered(item.requestId, orderId)
    })

    return { orderId: orderId, slipSaved: Boolean(slipUrl) }
  })
  if (!result.duplicate) {
    notifyAdmin(newOrderMessage(orderId, body, cleanItems, slipUrl, flags), [])
  }
  return result
}

function ensureOrderHeaders(sheet) {
  // ชีตเก่ามีหัวแค่ 10 คอลัมน์ แต่เขียน lineId ไว้คอลัมน์ที่ 11 แล้ว — ใส่หัวให้ก่อน คอลัมน์ใหม่จะได้ไม่ทับ
  const h11 = sheet.getRange(1, 11).getValue()
  if (String(h11).trim() === '') sheet.getRange(1, 11).setValue('lineId')
  return ensureHeaders(sheet, ORDER_EXTRA_HEADERS)
}

/** เทียบตะกร้ากับข้อมูลล่าสุด → เพิ่มข้อความใน flags (ไม่ปฏิเสธออเดอร์) */
function checkOrderItems(items, total, flags) {
  const products = {}
  readProducts().forEach((p) => (products[p.id] = p))
  const today = Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyy-MM-dd')
  let sum = 0
  items.forEach((item) => {
    sum += item.price * item.qty
    if (item.requestId) {
      const r = findRequest(item.requestId)
      if (!r) flags.push(item.requestId + ' ไม่พบคำขอ')
      else if (r.status === 'expired') flags.push(item.requestId + ' ราคาหมดอายุก่อนจ่าย')
      else if (r.status !== 'accepted' && r.status !== 'quoted') flags.push(item.requestId + ' สถานะ ' + r.status)
      else if (Number(r.quote) !== item.price) flags.push(item.requestId + ' ราคาในตะกร้า ' + item.price + ' ≠ ' + r.quote)
      return
    }
    const p = products[item.productId]
    if (!p) flags.push(item.productId + ' ไม่มีในร้าน')
    else if (!p.available) flags.push(item.productId + ' สินค้าหมด')
    else if (/^\d{4}-\d{2}-\d{2}$/.test(p.deadline) && p.deadline < today) flags.push(item.productId + ' เลยวันปิดรับ ' + p.deadline)
    else if (p.price !== item.price) flags.push(item.productId + ' ราคาในตะกร้า ' + item.price + ' ≠ ' + p.price)
  })
  if (Math.abs(sum - total) > 0.5) flags.push('ยอดรวม ' + total + ' ≠ ผลรวมรายการ ' + sum)
}

function saveSlipImage(base64, fileName, orderId) {
  const folder = driveFolder(SLIP_FOLDER_NAME)
  const bytes = Utilities.base64Decode(base64)
  const safeName = String(fileName || 'slip.jpg').replace(/[^\w.\-]/g, '_').slice(0, 80)
  const ext = safeName.split('.').pop().toLowerCase()
  const mimeType = ext === 'png' ? 'image/png' : 'image/jpeg'
  const blob = Utilities.newBlob(bytes, mimeType, orderId + '_' + safeName)
  // ไม่แชร์ลิงก์: สลิปมีข้อมูลบัญชีลูกค้า เปิดได้เฉพาะคนที่มีสิทธิ์ในโฟลเดอร์ Drive
  return folder.createFile(blob)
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

// ต้องมากกว่า 0 — ค่าอื่นเป็น 0 ได้ (packFee) แต่ห้ามติดลบ · ตรงกับ POSITIVE_KEYS ใน pricing.ts
const PRICING_POSITIVE = ['rate_kr', 'rate_jp', 'shipPerKg_kr', 'shipPerKg_jp', 'quoteValidHours']

function haulioPricing(map) {
  const out = {}
  Object.keys(PRICING_DEFAULTS).forEach((k) => {
    const v = settingNumber((map || {})[k], PRICING_DEFAULTS[k])
    out[k] = v < 0 || (v === 0 && PRICING_POSITIVE.indexOf(k) >= 0) ? PRICING_DEFAULTS[k] : v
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

/** แท็บ Requests — create=true สร้างให้ถ้ายังไม่มี (เรียกใน lock เท่านั้น) · false → null ถ้าไม่มี */
function requestsSheet(spreadsheet, create) {
  const ss = spreadsheet || SpreadsheetApp.openById(SHEET_ID)
  let sheet = ss.getSheetByName(REQUESTS_SHEET)
  if (!sheet && create !== false) {
    sheet = ss.insertSheet(REQUESTS_SHEET)
    sheet.appendRow(REQUEST_HEADERS)
    sheet.setFrozenRows(1)
  }
  return sheet
}

/** index คอลัมน์ (0-based) ตามหัวตารางจริงในชีต — แอดมินสลับคอลัมน์ได้ ขอแค่ชื่อหัวตรง */
function headerIndex(sheet) {
  const width = Math.max(sheet.getLastColumn(), 1)
  const headers = sheet.getRange(1, 1, 1, width).getValues()[0]
  const idx = {}
  headers.forEach((h, i) => {
    const k = String(h).trim()
    if (k) idx[k] = i
  })
  return idx
}

const REQUEST_ID_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789' // ไม่มี 0/O/1/I/L ที่อ่านสับสน

function newRequestId(existing) {
  for (let attempt = 0; attempt < 50; attempt++) {
    // 8 ตัว ≈ 8.5 แสนล้านแบบ — ใครมีรหัสก็เปิดดูรูป/หมายเหตุได้ จึงต้องเดาไม่ได้
    let id = 'REQ-'
    for (let i = 0; i < 8; i++) id += REQUEST_ID_ALPHABET[Math.floor(Math.random() * REQUEST_ID_ALPHABET.length)]
    if (!existing[id]) return id
  }
  throw new Error('cannot allocate request id')
}

// ฝากหาหลายชิ้นในครั้งเดียว: body.items = [{ title, link, qty, options, photos }] (ไม่มี items = ชิ้นเดียวแบบเดิม)
// แต่ละชิ้นได้ REQ ของตัวเอง (คิดราคา/ยืนยันแยกกันได้) ใช้ชื่อ LINE / เบอร์ / ประเทศ / หมายเหตุร่วมกัน
const MAX_REQUEST_ITEMS = 5
const MAX_REQUEST_PHOTOS_TOTAL = 10

function requestItems(body) {
  if (Array.isArray(body.items) && body.items.length) return body.items
  return [{ title: body.title, link: body.link, qty: body.qty, options: body.options, photos: body.photos }]
}

function createRequest(body) {
  const items = requestItems(body)
  if (items.length > MAX_REQUEST_ITEMS) return invalid('ฝากหาได้ครั้งละไม่เกิน ' + MAX_REQUEST_ITEMS + ' ชิ้น')
  let totalPhotos = 0
  for (let n = 0; n < items.length; n++) {
    const it = items[n] || {}
    const label = items.length > 1 ? 'ชิ้นที่ ' + (n + 1) + ': ' : ''
    const photos = Array.isArray(it.photos) ? it.photos : []
    if (photos.length === 0) return invalid(label + 'ต้องแนบรูปอย่างน้อย 1 รูป')
    if (photos.length > MAX_PHOTOS) return invalid(label + 'แนบรูปได้สูงสุด ' + MAX_PHOTOS + ' รูป')
    for (let i = 0; i < photos.length; i++) {
      const b = String((photos[i] && photos[i].base64) || '')
      if (!b) return invalid(label + 'รูปที่ ' + (i + 1) + ' เสีย ลองแนบใหม่')
      if (b.length > MAX_PHOTO_BASE64) return invalid(label + 'รูปที่ ' + (i + 1) + ' ใหญ่เกินไป ลองแนบใหม่')
    }
    totalPhotos += photos.length
    if (!String(it.title || '').trim()) return invalid(label + 'กรอกชื่อสินค้า / แบรนด์')
  }
  if (totalPhotos > MAX_REQUEST_PHOTOS_TOTAL) return invalid('แนบรูปรวมได้สูงสุด ' + MAX_REQUEST_PHOTOS_TOTAL + ' รูปต่อครั้ง')
  if (!String(body.lineName || '').trim() || !String(body.phone || '').trim()) return invalid('กรอกชื่อ LINE และเบอร์โทรศัพท์')
  const clientRef = cleanRef(body.clientRef)
  // ชิ้นเดียว = clientRef เดิม (เข้ากับข้อมูลเก่า) · หลายชิ้น = clientRef#1, #2, ...
  const refOf = (n) => (clientRef && items.length > 1 ? clientRef + '#' + (n + 1) : clientRef)

  // กดซ้ำหลังเน็ตหลุด → คืนรหัสเดิม ไม่อัปโหลดรูปซ้ำ
  if (clientRef) {
    const sheet = requestsSheet(null, false)
    if (sheet) {
      const prev = existingRequestIds(sheet, items.length, refOf)
      if (prev) return { requestId: prev[0], requestIds: prev, duplicate: true }
    }
  }

  if (overHourlyLimit('request', MAX_REQUESTS_PER_HOUR)) {
    return invalid('ตอนนี้มีคำขอเข้ามามากผิดปกติ ลองใหม่ภายหลัง หรือส่งรูปทาง LINE OA ของร้าน')
  }

  // อัปโหลดรูปก่อนเข้า lock (ช้า ไม่ควรขวางคนอื่น) ตั้งชื่อชั่วคราว แล้วค่อยเปลี่ยนเป็นรหัสคำขอ
  const baseKey = clientRef || Utilities.getUuid()
  const filesByItem = items.map((it, n) => {
    const files = []
    it.photos.forEach((p, i) => {
      try {
        files.push(saveRequestPhoto(p.base64, baseKey + '_' + (n + 1), i + 1))
      } catch (err) {
        console.error('request photo upload failed', baseKey, n + 1, i + 1, err)
      }
    })
    return files
  })
  const allFiles = [].concat.apply([], filesByItem)
  const missing = filesByItem.findIndex((f) => f.length === 0)
  if (missing >= 0) {
    allFiles.forEach((f) => f.setTrashed(true))
    return { error: 'server', message: 'อัปโหลดรูปไม่สำเร็จ ลองส่งอีกครั้ง หรือส่งรูปทาง LINE OA' }
  }

  const result = withLock(() => {
    const sheet = requestsSheet()
    const idx = ensureHeaders(sheet, ['clientRef'].concat(ATTR_KEYS))
    const prev = existingRequestIds(sheet, items.length, refOf)
    if (prev) return { requestId: prev[0], requestIds: prev, duplicate: true }

    const existing = {}
    if (sheet.getLastRow() > 1) {
      sheet
        .getRange(2, idx.requestId + 1, sheet.getLastRow() - 1, 1)
        .getValues()
        .forEach((r) => (existing[String(r[0]).trim().toUpperCase()] = true))
    }
    const note = cleanText(body.note, 1000)
    const ids = items.map((it, n) => {
      const requestId = newRequestId(existing)
      existing[requestId] = true
      const files = filesByItem[n]
      const values = {
        requestId: requestId,
        createdAt: new Date(),
        customerName: cleanText(body.customerName, 100),
        lineName: cleanText(body.lineName, 100),
        phone: "'" + String(body.phone || '').replace(/[^\d+]/g, '').slice(0, 16), // ' นำหน้า ให้ชีตเก็บเลข 0 ตัวแรกไว้
        country: body.country === 'jp' ? 'jp' : 'kr',
        title: cleanText(it.title, 200),
        link: /^https?:\/\//i.test(String(it.link || '').trim()) ? String(it.link).trim().slice(0, 500) : '',
        photoUrls: files.map((f) => photoUrl(f)).join(', '),
        qty: Math.min(99, Math.max(1, Math.floor(Number(it.qty)) || 1)),
        options: cleanText(it.options, 200),
        note: note,
        status: 'new',
        adminNote: [
          items.length > 1 ? 'ชุดเดียวกัน ' + (n + 1) + '/' + items.length : '',
          files.length < it.photos.length ? 'รูปอัปโหลดได้ ' + files.length + '/' + it.photos.length : '',
        ]
          .filter(Boolean)
          .join(' · '),
        clientRef: refOf(n),
      }
      ATTR_KEYS.forEach((k) => (values[k] = cleanAttr(body[k])))
      const row = new Array(sheet.getLastColumn()).fill('')
      Object.keys(values).forEach((k) => {
        if (idx[k] !== undefined) row[idx[k]] = values[k]
      })
      sheet.appendRow(row)
      return requestId
    })
    return { requestId: ids[0], requestIds: ids }
  })

  if (result.duplicate) {
    // อีกคำขอที่มาพร้อมกันบันทึกไปแล้ว — ทิ้งรูปชุดนี้
    allFiles.forEach((f) => f.setTrashed(true))
  } else {
    notifyAdmin(
      newRequestMessage(result.requestIds, body, items, filesByItem),
      filesByItem.map((f) => f[0]).filter(Boolean).map(lineImageUrl),
    )
    filesByItem.forEach((files, n) => {
      files.forEach((f, i) => {
        try {
          f.setName(result.requestIds[n] + '_' + (i + 1) + '.jpg')
        } catch (err) {
          // ชื่อไฟล์ไม่สำคัญ
        }
      })
    })
  }
  return result
}

/** รหัสคำขอเดิมของ clientRef นี้ (ครบทุกชิ้น) หรือ null */
function existingRequestIds(sheet, count, refOf) {
  if (!refOf(0)) return null
  const idx = headerIndex(sheet)
  const ids = []
  for (let n = 0; n < count; n++) {
    const id = findByClientRef(sheet, idx.clientRef, idx.requestId, refOf(n))
    if (!id) return n === 0 ? null : ids.length ? ids : null
    ids.push(id)
  }
  return ids
}

function saveRequestPhoto(base64, key, n) {
  const folder = driveFolder(REQUEST_FOLDER_NAME)
  const blob = Utilities.newBlob(Utilities.base64Decode(base64), 'image/jpeg', key + '_' + n + '.jpg')
  const file = folder.createFile(blob)
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW)
  return file
}

// ลิงก์ thumbnail เปิดเป็นรูปใน <img> ได้เสถียรกว่า uc?id=
function photoUrl(file) {
  return 'https://drive.google.com/thumbnail?id=' + file.getId() + '&sz=w1600'
}

function findRequestRow(sheet, idx, requestId) {
  if (idx.requestId === undefined || sheet.getLastRow() < 2) return -1
  const want = String(requestId || '').trim().toUpperCase()
  if (!want) return -1
  const ids = sheet.getRange(2, idx.requestId + 1, sheet.getLastRow() - 1, 1).getValues()
  for (let i = 0; i < ids.length; i++) {
    if (String(ids[i][0]).trim().toUpperCase() === want) return i + 2
  }
  return -1
}

/** ใบเสนอราคาหมดอายุทั้งตอน quoted และ accepted (ยืนยันแล้วแต่ยังไม่จ่าย) — ordered แล้วไม่หมดอายุ */
function isExpired(status, expiresAt) {
  return (status === 'quoted' || status === 'accepted') && isDate(expiresAt) && expiresAt.getTime() < Date.now()
}

/** ข้อมูลที่ลูกค้าเห็น — ไม่ส่งเบอร์/ชื่อ LINE/ต้นทุน/โน้ตแอดมินออกไป */
function findRequest(requestId) {
  if (!requestId) return null
  const sheet = requestsSheet(null, false)
  if (!sheet) return null
  const idx = headerIndex(sheet)
  const rowNum = findRequestRow(sheet, idx, requestId)
  if (rowNum < 0) return null
  const r = sheet.getRange(rowNum, 1, 1, sheet.getLastColumn()).getValues()[0]
  const get = (k) => (idx[k] === undefined ? '' : r[idx[k]])

  let status = String(get('status') || 'new').trim().toLowerCase()
  if (REQUEST_STATUSES.indexOf(status) < 0) status = 'new'
  const expiresAt = get('quoteExpiresAt')
  if (isExpired(status, expiresAt)) status = 'expired'
  const quote = Number(get('quote'))
  // แอดมินตั้ง quoted แต่ลืมใส่ราคา → ยังถือว่ารอแจ้งราคา (ไม่ให้กดยืนยันราคา 0)
  if ((status === 'quoted' || status === 'accepted') && !(quote > 0)) status = 'new'

  return {
    id: String(get('requestId')),
    createdAt: get('createdAt'),
    country: get('country') === 'jp' ? 'jp' : 'kr',
    title: String(get('title')),
    link: String(get('link')),
    photoUrls: String(get('photoUrls') || '')
      .split(',')
      .map((u) => u.trim())
      .filter(Boolean),
    qty: Number(get('qty')) || 1,
    options: String(get('options')),
    note: String(get('note')),
    quote: quote > 0 && status !== 'new' ? quote : null,
    quoteExpiresAt: isDate(expiresAt) ? expiresAt.toISOString() : '',
    status: status,
  }
}

/**
 * ลูกค้ากด "ยืนยันสั่ง" → accepted (เฉพาะใบเสนอราคาที่ยังไม่หมดอายุ)
 * ยืนยันไม่ได้ → { ok: false, status } บอกสถานะจริง (expired / ordered / unavailable / new) ให้แอปแสดงเหตุผล
 */
function acceptRequest(requestId) {
  return withLock(() => {
    const sheet = requestsSheet(null, false)
    if (!sheet) return { ok: false, status: 'unavailable' }
    const idx = headerIndex(sheet)
    const rowNum = findRequestRow(sheet, idx, requestId)
    if (rowNum < 0 || idx.status === undefined) return { ok: false, status: 'unavailable' }
    const current = findRequest(requestId)
    if (current.status === 'accepted') return { ok: true }
    if (current.status !== 'quoted') return { ok: false, status: current.status }
    sheet.getRange(rowNum, idx.status + 1).setValue('accepted')
    return { ok: true }
  })
}

/** เรียกจาก createOrder (อยู่ใน lock แล้ว) */
function markRequestOrdered(requestId, orderId) {
  const sheet = requestsSheet(null, false)
  if (!sheet) return
  const idx = headerIndex(sheet)
  const rowNum = findRequestRow(sheet, idx, requestId)
  if (rowNum < 0 || idx.status === undefined) return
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
function refreshRequestRow(sheet, rowNum, pricing, siteUrl, forceQuote, renewExpiry) {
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
  // แจ้งราคาใหม่หลังราคาเดิมหมดอายุ (แอดมินแก้ status/ราคา) → นับเวลาใหม่ ไม่งั้นลูกค้าเห็น "หมดอายุ" ทันที
  const stale = isDate(expiresAt) && expiresAt.getTime() < Date.now()
  if (String(get('status')).trim() === 'quoted' && (!(isDate(expiresAt)) || (renewExpiry && stale))) {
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
        expiresAt: isDate(expiresAt) ? formatThaiDate(expiresAt) : '',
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
  const renewInputs = ['status', 'originPrice', 'weightKg', 'quote'].map((k) => idx[k])
  const renewExpiry = editedCols.some((c) => renewInputs.indexOf(c) >= 0)

  const settings = settingsMap(e.source)
  const pricing = haulioPricing(settings)
  for (let row = e.range.getRow(); row <= e.range.getLastRow(); row++) {
    refreshRequestRow(sheet, row, pricing, settings.siteUrl, forceQuote, renewExpiry)
  }
}

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('Haulio')
    .addItem('คำนวณราคาฝากหาใหม่ทั้งแท็บ', 'recalcAllRequests')
    .addItem('ทดสอบแจ้งเตือน LINE', 'testLineNotify')
    .addItem('ปิดลิงก์สาธารณะของสลิปเก่า', 'lockOldSlips')
    .addToUi()
}

// ── แจ้งเตือนแอดมินทาง LINE OA (Messaging API push) ─────────────────────────
// ตั้งค่าใน Apps Script → Project Settings → Script properties (ห้ามใส่ในชีต — token เป็นความลับ):
//   LINE_CHANNEL_TOKEN = Channel access token (long-lived) ของ LINE OA (LINE Developers → Messaging API)
//   LINE_ADMIN_TO      = User ID ของแอดมิน (LINE Developers → Basic settings → Your user ID) คั่นด้วย , ได้หลายคน
// ไม่ได้ตั้งค่า = ไม่ส่ง (ออเดอร์ยังบันทึกปกติ) · ส่งไม่สำเร็จ = แค่ log ไม่ทำให้ออเดอร์พัง
const LINE_PUSH_URL = 'https://api.line.me/v2/bot/message/push'

// รูปที่ LINE ดึงได้ตรง (ไม่ redirect) — ไฟล์ต้องแชร์ "ทุกคนที่มีลิงก์" อยู่แล้ว (saveRequestPhoto ตั้งไว้)
function lineImageUrl(file) {
  return 'https://lh3.googleusercontent.com/d/' + file.getId()
}

/** ส่งข้อความ + รูป (สูงสุด 4 รูป, LINE รับ 5 ข้อความต่อครั้ง) ถึงแอดมินทุกคนใน LINE_ADMIN_TO */
function notifyAdmin(text, imageUrls) {
  try {
    const props = PropertiesService.getScriptProperties()
    const token = String(props.getProperty('LINE_CHANNEL_TOKEN') || '').trim()
    const to = String(props.getProperty('LINE_ADMIN_TO') || '')
      .split(',')
      .map((x) => x.trim())
      .filter(Boolean)
    if (!token || to.length === 0) return { sent: 0, skipped: 'not configured' }
    const messages = [{ type: 'text', text: String(text).slice(0, 4900) }].concat(
      (imageUrls || []).slice(0, 4).map((u) => ({ type: 'image', originalContentUrl: u + '=w1600', previewImageUrl: u + '=w400' })),
    )
    let sent = 0
    const errors = []
    to.forEach((id) => {
      const res = UrlFetchApp.fetch(LINE_PUSH_URL, {
        method: 'post',
        contentType: 'application/json',
        headers: { Authorization: 'Bearer ' + token },
        payload: JSON.stringify({ to: id, messages: messages }),
        muteHttpExceptions: true,
      })
      if (res.getResponseCode() === 200) sent++
      else errors.push(res.getResponseCode() + ' ' + String(res.getContentText()).slice(0, 200))
    })
    if (errors.length) console.error('LINE push failed', errors.join(' | '))
    return { sent: sent, errors: errors }
  } catch (err) {
    console.error('LINE push error', err)
    return { sent: 0, errors: [String(err)] }
  }
}

function sheetLink() {
  return 'https://docs.google.com/spreadsheets/d/' + SHEET_ID + '/edit'
}

function newOrderMessage(orderId, body, items, slipUrl, flags) {
  const count = items.reduce((n, i) => n + i.qty, 0)
  const lines = items.slice(0, 10).map((i) => '• ' + i.name + (i.variant ? ' (' + i.variant + ')' : '') + ' ×' + i.qty)
  if (items.length > 10) lines.push('• …อีก ' + (items.length - 10) + ' รายการ')
  return [
    '🛒 ออเดอร์ใหม่ ' + orderId,
    'ลูกค้า: ' + cleanText(body.customerName, 60) + (body.lineId ? ' · LINE ' + cleanText(body.lineId, 40) : ''),
    'ยอด ฿' + (Number(body.total) || 0).toLocaleString('en-US') + ' · ' + count + ' ชิ้น',
    lines.join('\n'),
    slipUrl ? 'สลิป: แนบแล้ว ✅' : 'สลิป: อัปโหลดไม่สำเร็จ ⚠️ ขอทาง LINE',
    flags.length ? '⚠️ ' + flags.join(' | ') : '',
    'เช็คสลิป → แท็บ Orders: ' + sheetLink(),
  ]
    .filter(Boolean)
    .join('\n')
}

function newRequestMessage(requestIds, body, items, filesByItem) {
  const lines = items.map((it, n) => {
    const qty = Math.min(99, Math.max(1, Math.floor(Number(it.qty)) || 1))
    return (
      (items.length > 1 ? (n + 1) + '. ' : '') +
      requestIds[n] + ' · ' + cleanText(it.title, 80) + ' ×' + qty +
      (it.options ? ' (' + cleanText(it.options, 40) + ')' : '') +
      ' · รูป ' + filesByItem[n].length
    )
  })
  return [
    '📷 ฝากหาใหม่' + (items.length > 1 ? ' ' + items.length + ' ชิ้น' : ''),
    lines.join('\n'),
    'LINE: ' + cleanText(body.lineName, 60),
    'ใส่ originPrice + weightKg แล้วแจ้งราคาใน 24 ชม. → แท็บ Requests: ' + sheetLink(),
  ].join('\n')
}

/** เมนู Haulio → ปิดลิงก์สาธารณะของสลิปที่อัปโหลดไว้ก่อนหน้านี้ (รันครั้งเดียวหลัง deploy) */
function lockOldSlips() {
  const files = driveFolder(SLIP_FOLDER_NAME).getFiles()
  let count = 0
  while (files.hasNext()) {
    files.next().setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE)
    count++
  }
  SpreadsheetApp.getUi().alert('ปิดลิงก์สาธารณะของสลิปแล้ว ' + count + ' ไฟล์')
}

/** เมนู Haulio → ทดสอบแจ้งเตือน LINE */
function testLineNotify() {
  const r = notifyAdmin('✅ ทดสอบแจ้งเตือนจาก Haulio Preorder — ถ้าเห็นข้อความนี้ แปลว่าตั้งค่าเรียบร้อย')
  const msg = r.skipped
    ? 'ยังไม่ได้ตั้งค่า LINE_CHANNEL_TOKEN / LINE_ADMIN_TO ใน Script properties'
    : 'ส่งสำเร็จ ' + r.sent + ' คน' + (r.errors && r.errors.length ? '\nผิดพลาด: ' + r.errors.join('\n') : '')
  try {
    SpreadsheetApp.getUi().alert(msg)
  } catch (err) {
    console.log(msg)
  }
  return r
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
