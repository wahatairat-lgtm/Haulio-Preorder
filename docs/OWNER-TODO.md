# สิ่งที่เจ้าของร้านต้องทำเอง — อัปเดต 2026-12-08

ลิงก์ที่ใช้บ่อย
- ชีตร้าน: https://docs.google.com/spreadsheets/d/1oe2Nj6b0-ylTgyPCEmLgP-95NAI8NA-J_1EiUU2ahEc/edit
- เว็บร้าน: https://wahatairat-lgtm.github.io/Haulio-Preorder/#/welcome
- Code.gs ล่าสุด: https://github.com/wahatairat-lgtm/Haulio-Preorder/blob/main/apps-script/Code.gs

## ด่วน (ก่อนมีออเดอร์จริง)

### 1. ✅ แจ้งเตือน LINE — เสร็จแล้ว 8 ธ.ค. (Version 9 · แนบรูปสลิป/รูปฝากหา · ฝากหาหลายชิ้นแจ้งรวมข้อความเดียว)
ขั้นตอนด้านล่างเก็บไว้ใช้ตอนเพิ่มแอดมิน (ใส่ User ID เพิ่มใน `LINE_ADMIN_TO` คั่น `,`)

A. หา User ID + Token
1. เปิด LINE OA Manager https://manager.line.biz → เลือกร้าน → ตั้งค่า (⚙️) → **Messaging API** → กด **ใช้ Messaging API** (ถ้ายังไม่เปิด) → เลือก/สร้าง Provider → ตกลง
2. เปิด LINE Developers https://developers.line.biz/console/ → Provider ของร้าน → channel ชื่อร้าน
3. แท็บ **Basic settings** → เลื่อนล่างสุด → ก๊อป **Your user ID** (ขึ้นต้น `U…`)
4. แท็บ **Messaging API** → ล่างสุด **Channel access token (long-lived)** → **Issue** → ก๊อป

B. ใส่ใน Apps Script
5. เปิดชีต → **ส่วนขยาย → Apps Script** (ใช้ Chrome ที่ล็อกอินแค่ wa.hatairat@gmail.com หรือหน้าต่างไม่ระบุตัวตน — ล็อกอินหลายบัญชีจะ error)
6. เมนูซ้าย ⚙️ **Project Settings** → เลื่อนลง **Script properties** → **Add script property** 2 อัน
   - `LINE_CHANNEL_TOKEN` = token ข้อ 4
   - `LINE_ADMIN_TO` = User ID ข้อ 3 (หลายคนคั่น `,`)
   - กด **Save script properties** · token ห้ามใส่ในชีต/ห้ามส่งใครดู
7. เมนูซ้าย `<>` Editor → เปิดลิงก์ Code.gs ล่าสุดข้างบน → ปุ่ม **Copy raw file** (ไอคอน 2 สี่เหลี่ยม มุมขวาบนของโค้ด) → กลับมา Apps Script คลิกในโค้ด ⌘A → ⌘V → ⌘S
8. **Deploy → Manage deployments** → เลือกอันที่ URL ลงท้าย `…hEod1Nm/exec` → ✏️ → Version: **New version** → **Deploy** → กด Authorize → เลือกบัญชี → Advanced → Go to (unsafe) → Allow
   - ห้ามกด New deployment (URL จะเปลี่ยน เว็บจะเรียกไม่ถึง)
9. กลับไปชีต → รีเฟรช → เมนู **Haulio → ทดสอบแจ้งเตือน LINE** → LINE ต้องเด้งข้อความ

### 2. ใส่ลิงก์แอด LINE OA (~2 นาที)
1. https://manager.line.biz → ร้าน → **เพิ่มเพื่อน** (Gain friends) → **URL เพิ่มเพื่อน** → ก๊อป (หน้าตา `https://lin.ee/xxxx`)
2. ชีต แท็บ **Settings** ช่อง **B21** (แถว `lineOaUrl`) → วางลิงก์
3. ผล: ปุ่ม "แอด LINE รับแจ้งราคา" หลังส่งฝากหาใช้งานได้

### 3. ปรับราคา F01 HUMAN MADE 3-Pack T-Shirt (~1 นาที)
- ต้นทุน ~฿2,300 ขาย ฿2,290–2,390 = แทบไม่มีกำไร
- แท็บ **Products** แถว 32 (F01) ช่อง D → เปลี่ยนเป็น **2990** หรือช่อง I (available) → **FALSE**

### 4. ทดสอบคิดราคาฝากหาอัตโนมัติ (ตอนได้คำขอแรก)
1. แท็บ **Requests** → แถวคำขอ → พิมพ์ `originPrice` (เยน) + `weightKg`
2. คอลัมน์ `quote`, `quoteExpiresAt`, `lineMessage` ต้องขึ้นเอง
3. ไม่ขึ้น → เมนู **Haulio → คำนวณราคาฝากหาใหม่ทั้งแท็บ** → ยังไม่ขึ้นบอก Claude
4. ก๊อป `lineMessage` ส่งลูกค้าใน LINE OA → เปลี่ยน `status` เป็น `quoted`

## ตั้งค่า LINE OA (สัปดาห์นี้)
ไฟล์คู่มือ: `marketing/line/setup.md` (ข้อความพร้อมวาง)
1. ข้อความทักทาย: https://manager.line.biz → ร้าน → **ข้อความตอบกลับอัตโนมัติ / ข้อความทักทาย** → วางจาก setup.md ส่วน Greeting
2. Rich menu: **หน้าหลัก → ริชเมนู → สร้าง** → ปุ่ม: เข้าร้าน (เว็บ), ฝากหา (`…/#/request`), เช็คสถานะ (`…/#/track`), ติดต่อแอดมิน
3. ตอบกลับอัตโนมัติตามคีย์เวิร์ด: วางจาก setup.md (AR01–AR11) — ถ้ายกเลิกนโยบาย "ไม่รับขายส่ง" แล้ว ให้ลบ AR11 ด้วย
4. Open Chat: ปักหมุดข้อความกติกาจาก `marketing/line/open-chat.md`

## ทำตามรอบ
| เมื่อไหร่ | ทำอะไร | ที่ไหน |
|---|---|---|
| ทุกครั้งเปิดรอบใหม่ | ใส่ `jp_openRange` / `jp_shipDate` (เช่น `1 ต.ค. – 2 ม.ค.`) | Settings แถว 8–9 |
| เปิดรอบเกาหลีอีก | ใส่ `kr_openRange` / `kr_shipDate` ใหม่ — แท็บเกาหลีกลับมาเองก่อนเปิด 14 วัน | Settings แถว 6–7 |
| ทุกครั้งเปิดรอบ | อัปเดตเรทกลาง `rate_jp` จาก https://wise.com/th/currency-converter/jpy-to-thb-rate | Settings B12 |
| ได้บิล cargo รอบแรก | `shipPerKg_jp` = ยอดบิล ÷ น้ำหนักรวม (kg) ปัดขึ้นหลักสิบ | Settings B14 |
| ทุกวัน 10:00–21:00 | เช็คสลิปแท็บ Orders → เปลี่ยน `status` · ใส่ `trackingNo` ตอนส่ง | Orders |
| ปิดรอบ 2 ม.ค. | สั่งของจากร้าน official ตามรายการใน Orders | — |

## เช็คทีหลัง (ไม่ด่วน)
- ราคา Montbell J25–J30: เว็บ https://webshop.montbell.jp ปิดปรับปรุงตอนหาข้อมูล → เทียบราคาเยนกับ `sheet-templates/new-jp-products-report.csv` ถ้าขึ้นราคา แก้ช่อง D ใน Products
- ลบไฟล์ทดสอบใน Drive: https://drive.google.com → โฟลเดอร์ `Haulio Preorder Requests` (ไฟล์ชื่อ REQ-QV5T, REQ-D6BE, REQ-EYJE, REQ-JNHD, REQ-4XR7, REQ-V86D + ไฟล์ 8 ธ.ค. ~14:13) และ `Haulio Preorder Slips` (~14:16)
- Apps Script เก่า (URL ลงท้าย `oAjvio`) ในอีกบัญชี: ไม่ใช้แล้ว ปล่อยไว้หรือ Archive deployment ได้
- ข้อความ "ไม่รับขายส่ง" ยังอยู่ใน IG Highlight / LINE auto-reply (`marketing/content/highlights.md`, `marketing/line/setup.md`) ถ้าเลิกนโยบายนี้แล้ว แก้ตอนตั้งค่า
- E06 Fam socks: ซ่อนอยู่ (ไม่มีรูป + ขาดทุน) ถ้าจะขายต่อ ใส่รูปใน `imageUrl` และขึ้นราคา
