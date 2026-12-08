// สร้างรายชื่อรูปสินค้าที่มีใน public/products → src/generated/localImages.ts
// ใช้ซ่อนการ์ดสินค้าที่ไม่มีรูป (ไม่มี imageUrl ในชีต และไม่มีไฟล์ products/<id>.jpg)
// รันอัตโนมัติก่อน dev/build (predev/prebuild)
import { readdirSync, writeFileSync } from 'node:fs'

const dir = new URL('../public/products/', import.meta.url)
const ids = readdirSync(dir)
  .filter((f) => /\.jpg$/i.test(f))
  .map((f) => f.replace(/\.jpg$/i, ''))
  .sort()
const out = `// สร้างโดย scripts/gen-image-list.mjs — ห้ามแก้เอง\nexport const LOCAL_IMAGES: ReadonlySet<string> = new Set(${JSON.stringify(ids)})\n`
writeFileSync(new URL('../src/generated/localImages.ts', import.meta.url), out)
console.log(`localImages: ${ids.length} files`)
