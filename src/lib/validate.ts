/**
 * ตรวจข้อมูลลูกค้าก่อนส่ง (ชื่อ / เบอร์ / LINE / ที่อยู่) — ไม่ผูกกับ DOM, ทดสอบใน checks.test.ts
 * คืน null = ผ่าน, string = ข้อความภาษาไทยที่โชว์ลูกค้าได้เลย
 */

/** เบอร์ไทย → รูปแบบ 0XXXXXXXXX (รับ 08x-xxx-xxxx, +66 8x..., 66 8x...) · ต่างประเทศ (+ นำหน้า) เก็บตัวเลขตามที่พิมพ์ */
export function normalizePhone(raw: string): string | null {
  const s = raw.trim()
  let digits = s.replace(/\D/g, '')
  if (/^\+/.test(s) && !digits.startsWith('66')) {
    return digits.length >= 8 && digits.length <= 15 ? '+' + digits : null
  }
  if (digits.startsWith('66') && (digits.length === 11 || digits.length === 10)) digits = '0' + digits.slice(2)
  if (/^0[689]\d{8}$/.test(digits)) return digits // มือถือ 10 หลัก
  if (/^0[2-7]\d{7}$/.test(digits)) return digits // บ้าน/ที่ทำงาน 9 หลัก
  return null
}

export function phoneError(raw: string): string | null {
  if (!raw.trim()) return 'กรอกเบอร์โทรศัพท์'
  return normalizePhone(raw) ? null : 'เบอร์โทรศัพท์ไม่ถูกต้อง (มือถือ 10 หลัก เช่น 0812345678)'
}

export function nameError(raw: string, label = 'ชื่อ'): string | null {
  const s = raw.trim().replace(/\s+/g, ' ')
  if (!s) return `กรอก${label}`
  if (s.length < 2) return `${label}สั้นเกินไป`
  if (s.length > 80) return `${label}ยาวเกินไป (ไม่เกิน 80 ตัวอักษร)`
  if (!/\p{L}/u.test(s)) return `${label}ต้องมีตัวอักษร`
  return null
}

export function lineIdError(raw: string): string | null {
  const s = raw.trim()
  if (!s) return 'กรอก LINE ID'
  if (s.length > 50) return 'LINE ID ยาวเกินไป'
  return null
}

export function addressError(raw: string): string | null {
  const s = raw.trim()
  if (!s) return 'กรอกที่อยู่จัดส่ง'
  if (s.length < 15) return 'ที่อยู่สั้นเกินไป ใส่บ้านเลขที่ ตำบล อำเภอ จังหวัด และรหัสไปรษณีย์'
  if (!/\d{5}/.test(s)) return 'ใส่รหัสไปรษณีย์ 5 หลักในที่อยู่ด้วย'
  return null
}

export function linkError(raw: string): string | null {
  const s = raw.trim()
  if (!s) return null
  if (!/^https?:\/\/\S+\.\S+/i.test(s)) return 'ลิงก์สินค้าต้องขึ้นต้นด้วย http:// หรือ https://'
  return null
}
