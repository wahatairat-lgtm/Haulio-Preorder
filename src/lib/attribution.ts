/**
 * เก็บว่าลูกค้ามาจากลิงก์ไหน (marketing/growth/measurement.md ข้อ 5) — ref + utm_*, first-touch / last-touch
 * ไม่เก็บข้อมูลส่วนบุคคล ไม่เก็บ fbclid · localStorage พังต้องไม่กระทบการสั่งซื้อ
 */
const KEY = 'haulio_attr'
const FIELDS = ['ref', 'utm_source', 'utm_medium', 'utm_campaign', 'utm_content'] as const
const FIRST_TTL_MS = 60 * 86_400_000

type Touch = Partial<Record<(typeof FIELDS)[number], string>> & { at: string }
interface Stored {
  first?: Touch
  last?: Touch
}

export function cleanAttr(v: string | null | undefined): string {
  return String(v ?? '').toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 40)
}

/** อ่านพารามิเตอร์จาก ?search และ query หลัง #/หน้า */
export function readParams(search: string, hash: string): Touch | null {
  const out: Touch = { at: '' }
  let found = false
  for (const q of [search, hash.includes('?') ? hash.slice(hash.indexOf('?')) : '']) {
    const p = new URLSearchParams(q)
    for (const f of FIELDS) {
      const v = cleanAttr(p.get(f))
      if (v) {
        out[f] = v
        found = true
      }
    }
  }
  return found ? out : null
}

/** รวม touch ใหม่เข้ากับที่เก็บไว้ (pure — ทดสอบได้) */
export function mergeTouch(stored: Stored, touch: Touch | null, now: number): Stored {
  if (!touch) return stored
  const t = { ...touch, at: new Date(now).toISOString() }
  const firstOld = !stored.first || now - Date.parse(stored.first.at) > FIRST_TTL_MS
  return { first: firstOld ? t : stored.first, last: t }
}

export function captureAttribution(loc: { search: string; hash: string } = window.location, now = Date.now()) {
  try {
    const stored = JSON.parse(localStorage.getItem(KEY) || '{}') as Stored
    const touch = readParams(loc.search, loc.hash)
    if (touch) localStorage.setItem(KEY, JSON.stringify(mergeTouch(stored, touch, now)))
  } catch {
    // โหมดส่วนตัว / LINE in-app browser — ข้าม
  }
}

export function getAttribution() {
  let s: Stored = {}
  try {
    s = JSON.parse(localStorage.getItem(KEY) || '{}') as Stored
  } catch {
    // ignore
  }
  return {
    ref: s.last?.ref ?? '',
    refFirst: s.first?.ref ?? '',
    utmSource: s.last?.utm_source ?? '',
    utmMedium: s.last?.utm_medium ?? '',
    utmCampaign: s.last?.utm_campaign ?? '',
    utmContent: s.last?.utm_content ?? '',
  }
}
