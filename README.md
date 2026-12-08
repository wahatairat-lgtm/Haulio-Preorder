# Haulio Preorder

เว็บแอปรับพรีออเดอร์สินค้าเกาหลี/ญี่ปุ่น มือถือเป็นหลัก ลูกค้าเลือกสินค้า โอนเงิน แนบสลิป

Stack: Vite + React + TypeScript + Tailwind v4 + **Google Sheet** (เป็นทั้งฐานข้อมูลและหน้าแอดมิน) ผ่าน Google Apps Script

ไม่มี Firebase / ไม่มี Cloudinary / ไม่มี Vercel — ใช้ Google account ที่มีอยู่แล้วเจ้าเดียว

## 1. Google Sheet

ไฟล์เดียว: [Haulio Preorder](https://docs.google.com/spreadsheets/d/1oe2Nj6b0-ylTgyPCEmLgP-95NAI8NA-J_1EiUU2ahEc/edit) — ต้องมี 4 แท็บ ชื่อตรงตามนี้เป๊ะๆ (ตัวพิมพ์ใหญ่เล็กตรงกัน): **Products**, **Orders**, **Settings**, **Requests** (แท็บ Requests ระบบสร้างให้เองตอนมีคำขอฝากหาแรก ถ้ายังไม่มี)

**แท็บ `Products`** หัวตาราง:

```
id | name | category | price | imageUrl | description | deadline | variants | available
```

- `category` ใส่ `kr` หรือ `jp` เท่านั้น
- `imageUrl` ต้องเป็นลิงก์รูปที่เปิดดูตรงๆได้ (ถ้าใช้ Google Drive: อัปโหลดรูป → คลิกขวา Share → Anyone with the link → เอา FILE_ID จากลิงก์มาใส่ในรูปแบบ `https://drive.google.com/uc?id=FILE_ID`)
- `variants` ใส่ชื่อรสคั่นด้วย comma หรือเว้นว่างถ้าไม่มีตัวเลือกรส
- `available` ใส่ `TRUE` หรือ `FALSE`

**แท็บ `Orders`** หัวตาราง (ระบบเติมแถวให้อัตโนมัติ ไม่ต้องพิมพ์เอง):

```
orderId | createdAt | customerName | customerPhone | address | note | itemsJson | total | slipUrl | status | lineId | clientRef | flags | trackingNo | adminNote
```

11 คอลัมน์แรกห้ามสลับลำดับ (สคริปต์เขียนตามตำแหน่ง) · คอลัมน์ `lineId` ถึง `adminNote` สคริปต์เติมหัวให้เองตอนมีออเดอร์แรกหลัง redeploy
- `flags` — สคริปต์เขียนเรื่องที่ต้องตรวจ (ราคาในตะกร้าไม่ตรง / สินค้าหมด / ฝากหาหมดอายุก่อนจ่าย / สลิปอัปโหลดไม่สำเร็จ)
- `trackingNo` — แอดมินกรอกเลขพัสดุ ลูกค้าเห็นที่หน้า "เช็คสถานะ"
- `adminNote` — โน้ตภายใน (เช่น คืนเงินรายการที่ของหมด, ส่งช้า) ลูกค้าไม่เห็น

แอดมินตรวจออเดอร์ที่นี่ — เปิดลิงก์ `slipUrl` ดูรูปสลิป แล้วพิมพ์ในช่อง `status` เป็น `paid` (ยืนยันแล้ว) / `rejected` (สลิปไม่ถูกต้อง) / `shipped` (จัดส่งแล้ว) / `done` (สำเร็จ) — ค่าเริ่มต้นตอนสั่งซื้อคือ `pending`

**แท็บ `Settings`** คอลัมน์ `key` กับ `value`:

```
bankName      | ใส่ชื่อธนาคาร
accountName   | ใส่ชื่อบัญชี
accountNumber | ใส่เลขบัญชี
promptpay     | (ถ้ามี)
kr_openRange  | 13-17 ต.ค. 69
kr_shipDate   | 19 ต.ค. 69
jp_openRange  | 25 ธ.ค. 69 - 3 ม.ค. 70
jp_shipDate   | 5 ม.ค. 70
```

key สำหรับสูตรราคาและฝากหา (ไม่ใส่ = ใช้ค่าเริ่มต้นในวงเล็บ — ตัวอย่างทั้งหมดอยู่ใน [`sheet-templates/Settings.csv`](sheet-templates/Settings.csv)):

| key | ความหมาย | ค่าเริ่มต้น |
|---|---|---|
| `rate_kr` / `rate_jp` | เรทจริง บาทต่อ 1 วอน / 1 เยน — **ต้องอัปเดตเองทุกรอบ** | 0.0247 / 0.2137 (ตัวอย่าง) |
| `fxBuffer` | เผื่อเรทขยับ + ค่าธรรมเนียมโอน/บัตร (ใส่ `0.05` หรือ `5%`) | 0.05 |
| `shipPerKg_kr` / `shipPerKg_jp` | ค่าขนส่งมาไทย บาท/kg | 400 / 450 |
| `packFee` | ค่าแพ็กต่อชิ้น | 15 |
| `markupCatalog` / `markupRequest` | กำไร % ของต้นทุนรวม (แคตตาล็อก / ฝากหา) | 0.30 / 0.35 |
| `minProfitCatalog` / `minProfitRequest` | กำไรขั้นต่ำต่อชิ้น (บาท) | 80 / 120 |
| `quoteValidHours` | ใบเสนอราคาฝากหาใช้ได้กี่ชั่วโมง | 48 |
| `lineOaUrl` | ลิงก์แอดเพื่อน LINE OA (เช่น `https://lin.ee/xxxx`) — ว่าง = ไม่โชว์ปุ่ม | ว่าง |
| `siteUrl` | ลิงก์เว็บ เช่น `https://<username>.github.io/Haulio-Preorder/` ใช้ใส่ลิงก์ติดตามในข้อความ LINE | ว่าง |

**สูตรราคา** (ใช้ทั้งแคตตาล็อกและฝากหา — รายละเอียด/เหตุผลใน [`docs/photo-request-spec.md`](docs/photo-request-spec.md)):

```
ต้นทุนรวม = ราคาต้นทาง × เรท × (1 + fxBuffer) + max(น้ำหนัก, 0.1kg) × shipPerKg + packFee
ราคาขาย   = ปัดขึ้นให้ลงท้าย 90 ของ max(ต้นทุนรวม × (1 + markup), ต้นทุนรวม + minProfit)
```

โค้ดสูตรมี 3 ที่ ต้องแก้ให้ตรงกันเสมอ: `src/lib/pricing.ts` (แอป), `apps-script/Code.gs` (ชีต), `sheet-templates/pricing.py` (สคริปต์แปลงแคตตาล็อก) — `npm test` เช็คว่าทั้งสามให้ผลตรงกับตัวอย่างในสเปก

**แท็บ `Requests`** (ฝากหา — ลูกค้าส่งรูปจากหน้า `/request` ระบบเติมแถวให้):

```
requestId | createdAt | customerName | lineName | phone | country | title | link | photoUrls | qty | options | note |
originPrice | weightKg | quote | quoteExpiresAt | status | adminNote | lineMessage
```

ขั้นตอนแอดมิน:

1. คำขอใหม่เข้ามาเป็น `status = new` รูปอยู่ในโฟลเดอร์ Drive **Haulio Preorder Requests** (ลิงก์ในช่อง `photoUrls`)
2. หาของได้ → กรอก `originPrice` (วอน/เยน ต่อชิ้น) และ `weightKg` → ช่อง `quote` (บาท/ชิ้น) คำนวณให้เอง ถ้าอยากตั้งราคาเองให้พิมพ์ทับในช่อง `quote` ได้
3. เปลี่ยน `status` เป็น `quoted` → ระบบเติม `quoteExpiresAt` (ตอนนี้ + `quoteValidHours`) และข้อความในช่อง `lineMessage`
4. copy ข้อความในช่อง `lineMessage` ไปส่งในแชท LINE OA ของลูกค้า (หาจาก `lineName`)
5. ลูกค้ากด "ยืนยันสั่ง" ที่หน้า `/request/REQ-xxxx` → `accepted` → ชำระเงิน/แนบสลิปตามปกติ → `ordered` (เลขออเดอร์จดไว้ใน `adminNote`)
6. หาไม่ได้/ของหมด → ตั้ง `status = unavailable` · เลยเวลาแล้วลูกค้ายังไม่ยืนยัน → หน้าลูกค้าแสดง "ราคาหมดอายุ" เอง (ถ้าจะให้ราคาใหม่: ลบ `quoteExpiresAt` แล้วตั้ง `quoted` อีกครั้ง)

เปลี่ยนเรท/ค่าส่งใน Settings แล้ว → เมนู **Haulio → คำนวณราคาฝากหาใหม่ทั้งแท็บ** (คำนวณใหม่เฉพาะแถวที่ยัง `new`) · ใช้เป็นสูตรในชีตก็ได้: `=HAULIO_QUOTE(ราคาต้นทาง, น้ำหนัก, "kr", "request")`

## 2. ติดตั้ง Apps Script (backend)

1. เปิดไฟล์ Sheet → เมนู **Extensions → Apps Script**
2. ลบโค้ดเดิมในไฟล์ `Code.gs` ออกให้หมด แล้ว copy เนื้อหาทั้งหมดจากไฟล์ [`apps-script/Code.gs`](apps-script/Code.gs) ในโปรเจกต์นี้มาวาง (มี ID ของไฟล์ Sheet ใส่ไว้ให้แล้ว)
3. กด **Deploy → New deployment**
4. เลือกประเภท (ไอคอนเฟือง) → **Web app**
5. Execute as: **Me** / Who has access: **Anyone**
6. กด **Deploy** → อาจมีหน้า "Authorize access" ให้กดอนุญาต (เป็นสคริปต์ของคุณเอง ปลอดภัย)
7. จะได้ **Web app URL** หน้าตาประมาณ `https://script.google.com/macros/s/xxxxx/exec` → copy เก็บไว้

> **อัปเดตฟีเจอร์ฝากหา (ธ.ค. 2026):** ต้อง copy `apps-script/Code.gs` ไปวางทับใหม่ทั้งไฟล์ แล้ว Deploy เป็น New version ตามย่อหน้าด้านล่าง ครั้งแรกจะมีหน้าขอสิทธิ์ใหม่ (สร้างโฟลเดอร์รูปฝากหาใน Drive) ให้กดอนุญาต จากนั้นเปิดไฟล์ Sheet ใหม่หนึ่งครั้งเพื่อให้เมนู **Haulio** ขึ้น — ถ้าไม่ redeploy หน้า `/request` จะส่งคำขอไม่ได้

ทุกครั้งที่แก้โค้ดใน Apps Script ต้องกด **Deploy → Manage deployments → แก้ไข (ดินสอ) → Version: New version → Deploy** ใหม่ ไม่งั้นโค้ดเก่าจะยังทำงานอยู่

## 3. ตั้งค่า environment

คัดลอก `.env.example` เป็น `.env`:

```
VITE_SHEET_API_URL=https://script.google.com/macros/s/xxxxx/exec
```

## 4. รันโปรเจกต์

```
npm install
npm run dev
npm test        # สูตรราคา (TS + Code.gs + Python) เทียบตัวอย่างในสเปก
```

ทดลองโดยไม่มี Sheet จริง: สร้างไฟล์ `.env.development.local` ใส่ `VITE_SHEET_API_URL=mock` แล้ว `npm run dev` → ใช้ API จำลองในเบราว์เซอร์ (`src/lib/mockApi.ts`) มีคำขอตัวอย่าง `REQ-DEMO` (แจ้งราคาแล้ว) `REQ-NEW1` `REQ-OLD1` (หมดอายุ) `REQ-GONE` และแจ้งราคาคำขอที่ส่งเองได้จาก console: `mockQuote('REQ-XXXX', 14000, 0.2)` (ใช้ตอน dev เท่านั้น build จริงไม่มี)

## 5. Deploy ขึ้น GitHub Pages

1. ใน GitHub repo → **Settings → Pages → Build and deployment → Source** เลือก **GitHub Actions**
2. **Settings → Secrets and variables → Actions → แท็บ Variables** → New repository variable → ชื่อ `VITE_SHEET_API_URL` ค่าเป็น Web app URL จากขั้นตอนที่ 2
3. push ขึ้น branch `main` → GitHub Actions จะ build+deploy อัตโนมัติ (ดูสถานะที่แท็บ Actions)
4. เว็บจะขึ้นที่ `https://<username>.github.io/Haulio-Preorder/`

## หน้าหลัก (ฝั่งลูกค้าเท่านั้น — ไม่มีหน้าแอดมินในแอปแล้ว)

- `/` แคตตาล็อกสินค้า แยกแท็บเกาหลี/ญี่ปุ่น กดเพิ่มลงตะกร้า
- `/cart` ตะกร้าสินค้า
- `/checkout` กรอกข้อมูลจัดส่ง + ดูบัญชีโอนเงิน + แนบรูปสลิป
- `/track` ลูกค้าเช็คสถานะออเดอร์ด้วยรหัสออเดอร์ (ใส่รหัส `REQ-` ได้ด้วย จะพาไปหน้าคำขอฝากหา)
- `/request` ฝากหา: แนบรูป 1–5 รูป (ย่อเหลือ ≤ 1MB/รูปในเครื่องก่อนส่ง) + ลิงก์ ชื่อสินค้า ประเทศ จำนวน ตัวเลือก ชื่อ LINE เบอร์ → ได้รหัส `REQ-xxxx`
- `/request/REQ-xxxx` สถานะคำขอ เมื่อแจ้งราคาแล้วกด "ยืนยันสั่ง" → เข้าตะกร้า → ชำระเงินตามปกติ (หน้านี้ไม่แสดงเบอร์/ชื่อ LINE)
- `/calc` เครื่องคิดราคาสำหรับแอดมิน (ไม่อยู่ในเมนู เปิดลิงก์ตรง) ใส่ราคาต้นทาง น้ำหนัก ประเทศ → ราคาขาย กำไร % และคัดลอกข้อความแจ้งราคา

## สคริปต์แปลงแคตตาล็อก (sheet-templates)

```
cd sheet-templates
python3 catalog_to_products.py Catelog.csv 0.2137 [Settings.csv]   # ญี่ปุ่น: เรทจริงบาท/เยน
python3 kr_to_products.py 0.0247 [Settings.csv]                    # เกาหลี: เรทจริงบาท/วอน
```

ใช้สูตรเดียวกับแอป: เพิ่มคอลัมน์น้ำหนักได้ (`Weight (kg)` ใน Catelog, `weight_kg` ใน kr-catalog.csv) ว่าง = 0.1 kg · ใส่ Settings.csv (export แท็บ Settings) เพื่อใช้ค่าส่ง/markup ชุดเดียวกับชีต · `price-report*.csv` ติดธง `UNDER` (ราคาเดิมต่ำกว่าสูตรใหม่) / `LOW` (price_override กำไรต่ำกว่าขั้นต่ำ)

การจัดการสินค้า/ตรวจสลิป/ตั้งค่า ทำโดยแก้ Google Sheet โดยตรงทั้งหมด

## Build

```
npm run build
```
