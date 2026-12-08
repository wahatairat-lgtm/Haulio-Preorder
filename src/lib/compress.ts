export const MAX_PHOTO_BYTES = 1_000_000

// ลองจากชัดสุดไปเล็กสุด หยุดที่ขั้นแรกที่ ≤ 1MB — รูปสินค้าต้องยังอ่านป้าย/ฉลากออก
const STEPS: [maxSide: number, quality: number][] = [
  [1600, 0.85],
  [1600, 0.72],
  [1280, 0.72],
  [1024, 0.65],
  [800, 0.6],
]

async function encode(bitmap: ImageBitmap, maxSide: number, quality: number): Promise<Blob | null> {
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  ctx.fillStyle = '#fff' // PNG โปร่งใส → พื้นขาว ไม่ใช่ดำ
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality))
}

/** บีบอัดรูปเป็น JPEG ≤ 1MB — ย่อไม่ได้/ยังใหญ่เกิน → throw ข้อความภาษาไทยให้ลูกค้าเลือกรูปใหม่ */
export async function compressPhoto(file: File, maxBytes = MAX_PHOTO_BYTES): Promise<Blob> {
  // Android บางเครื่องให้เลือกไฟล์อะไรก็ได้แม้ตั้ง accept="image/*" (PDF, วิดีโอ)
  if (file.type && !file.type.startsWith('image/')) {
    throw new Error(`${file.name} ไม่ใช่ไฟล์รูป แนบได้เฉพาะรูปภาพ`)
  }
  if (file.size === 0) throw new Error(`ไฟล์ ${file.name} ว่างเปล่า ลองเลือกรูปใหม่`)
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file)
  } catch {
    // เบราว์เซอร์เปิดไฟล์ไม่ได้ (เช่น HEIC บางเครื่อง) — ถ้าเป็น JPEG เล็กพออยู่แล้วก็ส่งได้เลย
    if (file.type === 'image/jpeg' && file.size <= maxBytes) return file
    const heic = /\.(heic|heif)$/i.test(file.name) || /hei[cf]/i.test(file.type)
    throw new Error(
      heic
        ? `เบราว์เซอร์นี้เปิดรูป HEIC (${file.name}) ไม่ได้ ลองแคปหน้าจอรูปนั้นแล้วแนบใหม่`
        : `เปิดรูป ${file.name} ไม่ได้ ลองแคปหน้าจอแล้วแนบใหม่`,
    )
  }
  try {
    for (const [side, q] of STEPS) {
      const blob = await encode(bitmap, side, q)
      if (blob && blob.size <= maxBytes) return blob
    }
  } finally {
    bitmap.close()
  }
  throw new Error(`รูป ${file.name} ใหญ่เกินไป ลองเลือกรูปอื่น`)
}

export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '')
    reader.onerror = () => reject(new Error('อ่านรูปไม่ได้ ลองเลือกรูปใหม่'))
    reader.readAsDataURL(blob)
  })
}
