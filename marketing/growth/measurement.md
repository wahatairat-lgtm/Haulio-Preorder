# การวัดผล — Haulio Preorder

ทีม Growth · อัปเดต 2026-12-08 · **ไฟล์หลักของทีม Growth ตอนนี้** · ตรงกับ `marketing/PLAN.md` "นโยบายร้าน"

**ขอบเขต: ออร์แกนิกล้วน — IG · LINE OA · LINE Open Chat** (+ เว็บ: ออเดอร์และฝากหา)
เจ้าของร้านตัดสินใจไม่ยิงแอด ไม่ทำ seeding ไม่ทำชวนเพื่อน ไม่มีบัตรแต้ม/คูปอง/เครดิต → ไม่มีต้นทุนหาลูกค้าเป็นเงิน ตัวที่วัดคือ **ช่องไหนพาเพื่อน LINE / ออเดอร์ / ฝากหา มาได้มากที่สุดต่อแรงที่ลงไป**
เครื่องมือ: IG Insights, LINE OA Manager, หน้า Open Chat, Google Sheet ร้าน + สเปกแก้เว็บเล็กน้อย (ข้อ 5 — ทีม Dev ทำหลัง QA)

## 1. วัดอะไรได้จากที่มีอยู่แล้ว

| ช่องทาง | แหล่งตัวเลข | ตัวเลขที่จด |
|---|---|---|
| IG | Insights (แอป IG → แดชบอร์ดมืออาชีพ) | ผู้ติดตาม, Reach, ยอดดู Reels, saves/shares, **link taps ในไบโอ**, Story link clicks, DM ใหม่ |
| LINE OA | OA Manager → สถิติ/Insight | เพื่อนทั้งหมด, เพื่อนใหม่, บล็อก (คำนวณ block rate), จำนวนข้อความบรอดแคสต์ที่ใช้ไป (โควตา), อัตราเปิดบรอดแคสต์ถ้า OA Manager แสดง |
| Open Chat | หน้า Open Chat | จำนวนสมาชิก |
| เว็บ — ออเดอร์ | แท็บ `Orders` | จำนวนออเดอร์, ยอดรวม, ลูกค้าใหม่/ซ้ำ (เทียบเบอร์), **ref** (หลังแก้เว็บข้อ 5) |
| เว็บ — ฝากหา | แท็บ `Requests` | REQ ใหม่, `quoted`, `accepted`, `ordered`, `expired`, `unavailable`, **ref** (หลังแก้เว็บ) |

**ที่วัดไม่ได้วันนี้**: จำนวนคนเข้าเว็บ (GitHub Pages ไม่มีสถิติ เว็บยังไม่มี analytics) → ใช้ "ออเดอร์/REQ ที่มี ref" + "เพื่อน LINE ใหม่ช่วงหลังโพสต์" เป็นตัววัดหลัก · อยากได้ยอดเข้าเว็บ = งานแก้โค้ดแยก (ไม่อยู่ในสเปกนี้)

## 2. ลิงก์ติดตาม — กติกาตั้งชื่อ

เว็บใช้ HashRouter → **ใส่พารามิเตอร์ไว้หลัง `#/หน้า`** เสมอ:

```
https://wahatairat-lgtm.github.io/Haulio-Preorder/#/welcome?ref=<ref>
https://wahatairat-lgtm.github.io/Haulio-Preorder/#/request?ref=<ref>
```

- ใช้ `ref` ตัวเดียวเป็นหลัก (สั้น พิมพ์ในแคปชัน/ข้อความ LINE ได้)
- `utm_source` / `utm_medium` / `utm_campaign` / `utm_content` รองรับด้วย (ข้อ 5) — ใช้เมื่ออยากแยกละเอียด เช่น `?utm_source=ig&utm_medium=story&utm_campaign=ny-2570` · ถ้าใส่ทั้งคู่ ให้ `ref` เป็นตัวหลักในการนับ
- ตัวอักษร: a–z 0–9 และ `-` เท่านั้น ตัวเล็กทั้งหมด ยาวไม่เกิน 40

| ช่องทาง | รูปแบบ `ref` | ตัวอย่าง |
|---|---|---|
| ลิงก์ไบโอ IG | `ig-bio` | `#/welcome?ref=ig-bio` |
| Story link sticker | `ig-story-<yymmdd>` | `ig-story-261215` |
| Reel (ลิงก์ในคอมเมนต์ปักหมุด/ตอบ DM) | `ig-reel-<ชื่อสั้น>` | `ig-reel-request` |
| IG DM (แอดมินส่งลิงก์ตอบแชท) | `ig-dm` | `#/request?ref=ig-dm` |
| Highlight IG | `ig-hl-<ชื่อ>` | `ig-hl-howto` |
| Open Chat ประกาศรอบ | `oc-<yymmdd>` | `oc-261222` |
| Open Chat ข้อความปักหมุด/โน้ต | `oc-pin` | `oc-pin` |
| LINE OA broadcast | `line-b<เลขบรอดแคสต์>` | `line-b8` |
| LINE OA rich menu | `line-menu-<ปุ่ม>` | `line-menu-shop`, `line-menu-request` |
| LINE OA greeting / auto-reply | `line-greet`, `line-auto-<คีย์เวิร์ด>` | `line-greet`, `line-auto-request` (ใช้อังกฤษเท่านั้น) |
| TikTok (ถ้าเริ่มทำ) | `tt-bio`, `tt-<ชื่อ>` | `tt-bio` |
| สงวนไว้ — ไม่ใช้ตอนนี้ | `ad-*`, `kol-*`, `fr-*` | ใช้เมื่อเจ้าของร้านเปิดแอด/seeding/ชวนเพื่อน |

**ลิงก์ LINE OA (lin.ee)** ใส่พารามิเตอร์ไม่ได้ผล → ช่องทาง IG ที่อยากวัดว่าพาเพื่อน LINE มาเท่าไหร่ ให้ชี้ไป `#/welcome?ref=...` (มีปุ่มแอด LINE) แทน lin.ee ตรง ๆ · ส่วนลิงก์ใน LINE เอง (rich menu/บรอดแคสต์) ชี้ไปหน้าเว็บที่ต้องการพร้อม `ref`

**ทะเบียนลิงก์** แท็บ `Links`:
```
ref | channel(ig/line/oc/tt) | url เต็ม | สร้างวันที่ | ใช้ที่ไหน (โพสต์/สตอรี่/บรอดแคสต์/ปุ่ม) | หมายเหตุ
```
ห้ามใช้ `ref` ซ้ำในสองที่ — ถ้าไม่แน่ใจ เพิ่มวันที่ท้าย · ทีม Content และ LINE หยิบลิงก์จากแท็บนี้

**ก่อนเว็บเก็บ ref ได้ (ข้อ 5) ทำยังไง**: ใช้ลิงก์ `ref` ไปเลย (เว็บไม่พัง แค่ยังไม่บันทึก) + แอดมินถามในแชท LINE ตอนลูกค้าส่งสลิปแรก "รู้จักร้านจากไหนคะ" (quick reply: IG / Open Chat / เพื่อนบอก / TikTok / อื่น ๆ) แล้วจดลงคอลัมน์ `ref` ในแท็บ Orders เอง (`ig`, `oc`, `word`, `tt`, `other`)

## 3. KPI sheet รายสัปดาห์ (ตรงกับเป้า 90 วันใน PLAN.md)

Google Sheet แยก (หรือแท็บใหม่ในไฟล์ร้าน) ชื่อ **`Haulio KPI`** · กรอกทุกวันจันทร์ ~15 นาที

### แท็บ `Weekly` — 1 แถว = 1 สัปดาห์ (จันทร์–อาทิตย์)

| กลุ่ม | คอลัมน์ | ที่มา | เป้า (PLAN.md) |
|---|---|---|---|
| เวลา | `weekStart`, `round` (เช่น ny-2570) | — | |
| IG | `igFollowers`, `igFollowersNew`, `igReach`, `posts`, `reels`, `stories`, `topReel` (ชื่อ), `topReelViews`, `bioLinkTaps`, `storyLinkClicks`, `igDMs` | IG Insights | |
| LINE OA | `lineFriends` (สะสม), `lineNew`, `lineBlocks`, `blockRate`, `broadcastsSent`, `msgQuotaUsed` | OA Manager | +300 ใน 90 วัน (~25/สัปดาห์) · block < 15% · อัปเกรดแพ็กเกจเมื่อเพื่อน ~150 |
| Open Chat | `ocMembers`, `ocNew`, `ocAnnouncements` | Open Chat | |
| ฝากหา | `reqNew`, `reqQuoted`, `reqOrdered`, `reqConv` = ordered ÷ new (นับตามสัปดาห์ที่ REQ ถูกสร้าง), `quoteWithin24h` (%) | แท็บ Requests | 30/เดือน (~7/สัปดาห์) · แปลง ≥ 40% · แจ้งราคาใน 24 ชม. |
| ออเดอร์ | `orders`, `ordersPaid`, `revenue`, `grossProfit` (ประมาณจากสูตรราคา), `newCustomers`, `repeatCustomers`, `repeatRate` | แท็บ Orders | ออเดอร์/รอบ +50% · ซื้อซ้ำ ≥ 30% |
| แหล่งที่มา | `src_ig`, `src_line`, `src_oc`, `src_tt`, `src_unknown` — นับออเดอร์ (และ `reqSrc_*` สำหรับ REQ) จาก prefix ของ `ref` | แท็บ Orders / Requests | ดูว่าช่องไหนพาลูกค้าใหม่มา |
| คืนเงิน | `itemRefunds` (ของหมด/หาไม่ได้ — คืนเฉพาะรายการ), `lateRefunds` (ส่งช้า > 14 วัน) | แท็บ Orders `adminNote` | ใช้ดูว่ากระทบความเชื่อใจ/ซื้อซ้ำไหม |
| บันทึก | `whatWeDid`, `nextWeek` | — | |

สูตรตัวอย่าง (เมื่อแท็บ Orders มีคอลัมน์ `ref` — ข้อ 5 หรือจดเอง):
```
src_ig    =COUNTIFS(Orders!ref,"ig*",Orders!createdAt,">="&A2,Orders!createdAt,"<"&A2+7)
src_oc    =COUNTIFS(Orders!ref,"oc*",Orders!createdAt,">="&A2,Orders!createdAt,"<"&A2+7)
blockRate =IFERROR(lineBlocks/lineNew,"")
reqConv   =IFERROR(reqOrdered/reqNew,"")
```
(ใช้ named range หรืออ้างคอลัมน์ตามตำแหน่งจริงในไฟล์)

**ลูกค้าใหม่ vs ซ้ำ**: เบอร์ (`customerPhone`) ที่ปรากฏครั้งแรกในสัปดาห์นั้น = ใหม่ · เคยมีก่อนหน้า = ซ้ำ (ใช้ `COUNTIF` ช่วงก่อนหน้าแถว)

### แท็บ `Posts` — 1 แถว = 1 โพสต์/สตอรี่/บรอดแคสต์ (ตัววัดหลักของงานออร์แกนิก)
```
date | channel(ig-reel/ig-story/ig-post/line-broadcast/oc-announce) | topic | ref |
reach_or_delivered | views | saves | shares | linkTaps | lineNew48h | ordersRef7d | reqRef7d | note
```
- `lineNew48h` = เพื่อน LINE ใหม่ใน 48 ชม. หลังโพสต์ (ประมาณ — ถ้าโพสต์ซ้อนกันให้ใส่หมายเหตุ)
- `ordersRef7d` / `reqRef7d` = ออเดอร์/REQ ที่ `ref` ตรงกับโพสต์นี้ใน 7 วัน
- ทีม Content ใช้แท็บนี้เลือก "Reel ที่ชนะประจำสัปดาห์" (saves+shares ต่อ reach สูงสุด) มาทำซ้ำ/ทำต่อ

### แท็บ `Round` — สรุปต่อรอบเปิดสั่ง
```
round | openFrom | openTo | orders | revenue | grossProfit | newCustomers | repeatRate |
newBySource(ig/line/oc/tt/unknown) | reqNew | reqConv | lineFriendsEnd | blockRateAvg | itemRefunds | vsLastRound(%) | lessons
```
ใช้ตัดสินใจรอบถัดไป: ช่องไหน/หัวข้อไหนควรโพสต์มากขึ้น, ความถี่บรอดแคสต์ (ดู block rate), เวลาประกาศใน Open Chat

### แท็บอื่น
`Links` (ข้อ 2)

## 4. จังหวะการดูตัวเลข

| ความถี่ | ทำอะไร |
|---|---|
| 1–2 วันหลังโพสต์ Reel / บรอดแคสต์ | กรอกแท็บ `Posts`: saves+shares, link taps, เพื่อน LINE ใหม่ |
| ทุกจันทร์ | กรอกแท็บ `Weekly` · block rate > 15% → ลดความถี่บรอดแคสต์ (แจ้งทีม LINE) · เช็คเพื่อนถึง ~150 → อัปเกรดแพ็กเกจ LINE OA |
| สิ้นรอบ | กรอกแท็บ `Round` · เลือกหัวข้อ/ช่องที่ได้ผลสำหรับรอบหน้า |
| สิ้น 90 วัน | เทียบเป้าใน PLAN.md ปรับเป้าตามตัวเลขฐานจริง |

---

## 5. สเปกแก้เว็บ: เก็บ `ref` / UTM ลงแท็บ Orders และ Requests

> **สเปกเท่านั้น — ทีม Growth ไม่แก้โค้ด** ทีม Dev/QA เป็นเจ้าของ `src/` และ `apps-script/` · **ตัดสินใจแล้ว (G6): สร้างหลัง session QA ปัจจุบันเสร็จ** ระหว่างนี้ใช้การถาม "รู้จักร้านจากไหนคะ" ในแชท (ข้อ 2)
> ขนาดงานประมาณ: ไฟล์ใหม่ 1 ไฟล์ + แก้ 3–4 จุด

### เป้าหมาย
ออเดอร์และคำขอฝากหาทุกแถว บันทึกว่าลูกค้ามาจากลิงก์ไหน (first-touch และ last-touch) โดยไม่เก็บข้อมูลส่วนบุคคลเพิ่ม

### ฝั่งเว็บ (`src/`)

1. **ไฟล์ใหม่ `src/lib/attribution.ts`**
   - `captureAttribution()` เรียกครั้งเดียวตอนแอปโหลด (`main.tsx` หรือ `App.tsx`) และทุกครั้งที่ route เปลี่ยน
   - อ่านพารามิเตอร์จาก **ทั้งสองที่**: `window.location.search` (เผื่อลิงก์แบบ `/?ref=x#/welcome` หรือ Meta เติม `?fbclid=` หน้าส่วน hash) และ query หลัง hash (`useSearchParams` / แยกจาก `location.hash`)
   - คีย์ที่รับ: `ref`, `utm_source`, `utm_medium`, `utm_campaign`, `utm_content` · ไม่เก็บ `fbclid` (ยาว ไม่ใช้)
   - ทำความสะอาด: ตัวเล็ก, เหลือเฉพาะ `[a-z0-9_-]`, ตัดที่ 40 ตัวอักษร · ค่าว่างหลังทำความสะอาด = ไม่มี
   - เก็บใน `localStorage` คีย์ `haulio_attr`:
     ```json
     { "first": { "ref": "ig-bio", "utm_source": "", "utm_medium": "", "utm_campaign": "", "utm_content": "", "at": "2026-12-15T10:00:00Z" },
       "last":  { "ref": "oc-261222", ..., "at": "2026-12-28T20:00:00Z" } }
     ```
     - `first` เขียนครั้งเดียว ไม่ทับ (เว้นแต่เก่ากว่า 60 วัน → เริ่มใหม่)
     - `last` ทับทุกครั้งที่ URL มีพารามิเตอร์ใหม่ · URL ไม่มีพารามิเตอร์ = ไม่แตะ
     - ครอบ `try/catch` ทุกการเข้าถึง localStorage (โหมดส่วนตัว / LINE in-app browser) — พังต้องไม่กระทบการสั่งซื้อ
   - `getAttribution(): { ref, refFirst, utmSource, utmMedium, utmCampaign, utmContent }` — ค่า `ref`/`utm*` มาจาก `last`, `refFirst` มาจาก `first.ref`
2. **`src/lib/api.ts`** — `submitOrder` และ `submitRequest` แนบ `...getAttribution()` เข้า body (ไม่ต้องแก้ interface ของหน้า Checkout/Request)
3. **ไม่แสดงอะไรใหม่บน UI** · ไม่เปลี่ยน URL ที่ลูกค้าเห็น (ลิงก์ copy ใน `RequestStatusPage` ตัด query อยู่แล้ว — คงไว้ ไม่ให้ ref ของคนหนึ่งติดไปกับลิงก์ที่แชร์ต่อ)
4. **mockApi** — รับฟิลด์ใหม่และ log ไว้ เพื่อทดสอบใน dev

### ฝั่ง Apps Script (`apps-script/Code.gs`)

5. **Requests** — เพิ่มชื่อคอลัมน์ `ref`, `refFirst`, `utmSource`, `utmMedium`, `utmCampaign`, `utmContent` ท้าย `REQUEST_HEADERS` · `createRequest` ใส่ค่าใน `values` (ใช้ `headerIndex` อยู่แล้ว → แท็บเดิมแค่เพิ่มหัวคอลัมน์เองก็ทำงาน) · ทำความสะอาดซ้ำฝั่งเซิร์ฟเวอร์ (regex เดียวกัน, ตัด 40)
6. **Orders** — `createOrder` ตอนนี้ `appendRow` แบบเรียงตำแหน่ง → เพิ่ม 6 ค่าต่อท้ายหลัง `lineId` ตามลำดับเดียวกับข้อ 5
   - ⚠️ พบระหว่างอ่านโค้ด: `createOrder` เขียน 11 ค่า (มี `lineId` ท้ายสุด) แต่ `sheet-templates/Orders.csv` มีหัวคอลัมน์แค่ 10 (ไม่มี `lineId`) → ทีม Dev ควรเพิ่มหัว `lineId` ในเทมเพลต (และแท็บจริง) ก่อนต่อคอลัมน์ ref · หรือเปลี่ยน `createOrder` ให้เขียนตามชื่อหัวคอลัมน์แบบ `createRequest` (ปลอดภัยกว่า)
7. **คำขอฝากหาที่กลายเป็นออเดอร์** — ออเดอร์ได้ `ref` จาก localStorage ของเครื่องที่กดสั่ง (ปกติเครื่องเดียวกับตอนฝากหา) ไม่ต้องโยงย้อนจาก Requests

### เกณฑ์รับงาน (acceptance)
- เปิด `#/welcome?ref=IG-Bio!!` → สั่งของ → แถวใหม่ในแท็บ Orders มี `ref` = `ig-bio`, `refFirst` = `ig-bio`
- เปิดลิงก์ `ref=a` วันแรก, `ref=b` วันถัดมา แล้วสั่ง → `ref`=`b`, `refFirst`=`a`
- เปิดเว็บโดยไม่มีพารามิเตอร์ (ไม่เคยมี) → สั่งได้ปกติ คอลัมน์ ref ว่าง
- localStorage ใช้ไม่ได้ (บล็อก) → สั่งได้ปกติ ไม่มี error
- ส่งคำขอ `#/request?ref=ig-reel-request` → แถวในแท็บ Requests มี `ref` ถูกต้อง
- Apps Script redeploy แล้วแท็บเดิมที่ยังไม่มีหัวคอลัมน์ใหม่ → ไม่พัง (Requests ข้ามคีย์ที่ไม่มีหัว; Orders ระบุในขั้นตอน redeploy ให้เพิ่มหัวคอลัมน์ก่อน)
- unit test สำหรับฟังก์ชันทำความสะอาด + ลำดับ first/last (ใช้ test runner เดิมเหมือน `pricing.test.ts`)

### ความเป็นส่วนตัว
เก็บเฉพาะชื่อช่องทางที่ร้านตั้งเอง ไม่เก็บ IP / user agent / fbclid
