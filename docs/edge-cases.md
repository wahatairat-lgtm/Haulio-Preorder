# Edge cases — customer flow + photo request

Audit 2026-12-08, before marketing pushes traffic. Covers catalog → cart → checkout/slip → track, and
request submit → quoted → accept → checkout. "Fixed" = code changed and covered by a test or a mock check;
"Accepted" = deliberate behaviour, nothing to change; "Owner" = needs a decision or an action by the shop owner.

Tests: `src/lib/checks.test.ts` (client logic), `src/lib/codegs.test.ts` (runs `apps-script/Code.gs` in node
against in-memory fakes of SpreadsheetApp / DriveApp / LockService), `src/lib/pricing.test.ts`.
Mock switches: `src/lib/mockApi.ts` header (`mockFail({...})`, `mockProduct`, `mockExpire`, `mockStatus`).

## Backend and network

| Case | Behaviour now | Status |
|---|---|---|
| Apps Script not redeployed yet (old version answers `{error:'unknown type'/'unknown action'}`) | `ApiError('outdated')` → "ระบบร้านกำลังอัปเดต … ทัก LINE OA" on request status, request submit (plus "ส่งรูปทาง LINE OA แทน" button), accept. Never shown as "ไม่พบคำขอ". Mock: `mockFail({outdated:true})` | Fixed (test `http: old Apps Script`; checked in browser) |
| Network failure on GET | Retries twice with backoff, then "เชื่อมต่ออินเทอร์เน็ตไม่ได้ …" + retry button (request page) / message (track) | Fixed (test; browser: track page offline) |
| Apps Script cold start slower than timeout | GET: 25 s timeout × 3 attempts, then "ระบบร้านตอบช้ากว่าปกติ". Catalog keeps showing cached products | Fixed (test `cold-start timeout`) |
| Apps Script throws → Google HTML error page instead of JSON | Client treats as `server` error (retried for GET). Server now wraps `doGet`/`doPost` in try/catch and answers `{error:'server', message}` | Fixed (tests both sides) |
| POST lost after server saved (timeout / network drop) | POST is never auto-retried. Each submit carries a `clientRef`; customer presses again → server returns the same order / REQ id (dedupe on `clientRef`, checked again inside the lock). Message tells customer it is safe to press again | Fixed (codegs dedupe tests; browser: `mockFail({postTimeoutOnce:true})` → retry gave same order id, one row) |
| Double-tap / triple-tap submit (order, request, accept) | Ref guard blocks re-entry before React re-renders; button disabled while sending | Fixed (browser: 3 clicks → 1 order) |
| Two customers at once (ids, appendRow, accept) | `withLock` (ScriptLock, 25 s) around order append + request marking, request id allocation + append, accept. Lock not obtained → `{error:'busy'}` → "มีลูกค้าส่งพร้อมกันหลายคน ลองกดอีกครั้ง". Photo/slip uploads happen outside the lock so they don't block others | Fixed (codegs busy test) |
| Malformed POST body | `{error:'invalid'}` with Thai message | Fixed |
| `VITE_SHEET_API_URL` missing in build | `ApiError('config')` → "ยังเชื่อมต่อร้านไม่ได้ …" | Fixed |

## Catalog and cart

| Case | Behaviour now | Status |
|---|---|---|
| Product set `available=FALSE` while in a stale localStorage cart | Cart line shows "สินค้าหมดแล้ว ลบออกก่อนชำระเงิน"; "ไปชำระเงิน" and checkout submit disabled until removed. Server also flags it on the order | Fixed (test; browser) |
| Product deleted from Products tab | "สินค้านี้ไม่มีในร้านแล้ว …", blocks | Fixed (test; browser) |
| Product deadline passed (cart or product sheet) | Deadline parsed as Bangkok end-of-day (`2026-10-15`, Sheets Date, `15/10/2569`). Product sheet button "ปิดรับแล้ว"; cart line blocks. Unparseable text never blocks. Server sends Date deadlines as `yyyy-MM-dd` | Fixed (test; browser) |
| Price changed after adding to cart | Cart price updated to current price automatically, line shows "ราคาสินค้าอัปเดตแล้ว (เดิม ฿x)" | Fixed (test; browser) |
| Product list fails to load during cart check | No catalog line is blocked (never block on our own outage); server re-checks and flags | Accepted |
| Corrupt / old-format cart in localStorage | Invalid rows dropped on load, page doesn't crash | Fixed (browser) |
| Mixed kr + jp cart | Allowed. Cart and checkout show ship date per country and "มาคนละรอบ อาจได้รับไม่พร้อมกัน" | Fixed |
| Round window text says next round (current round over) | Not blocking — the round label already shows "เร็วๆ นี้"; per-product `deadline` is the hard stop | Accepted / Owner: set `deadline` on products if a round must close hard |
| Products tab uses Thai category (`เกาหลี` as in `Products.csv` template) | Server maps to `kr`/`jp`; rows with no price or unknown category come back `available:false` | Fixed (codegs test) |

## Checkout and slip

| Case | Behaviour now | Status |
|---|---|---|
| Settings fails to load and no cache | Bank card replaced by "โหลดเลขบัญชีไม่ได้ … ลองใหม่"; submit disabled (customer can't pay into "-") | Fixed |
| Settings tab blank (`accountNumber` and `promptpay` empty) | "ร้านยังไม่ได้ใส่เลขบัญชี ทัก LINE OA ก่อนโอนเงิน"; submit disabled | Fixed (browser `mockFail({blankSettings:true})`) |
| Blank pricing keys / `0` / negative rate, ship, quoteValidHours | Fall back to spec defaults in TS, Code.gs and Python (`packFee`, `minProfit*` may be 0) | Fixed (test) |
| Blank `lineOaUrl` / `siteUrl` / schedule | LINE buttons hidden, LINE message omits link, round label hidden | Accepted |
| Name / phone / LINE / address validation | Thai mobile `0[689]xxxxxxxx`, landline 9 digits, `+66` normalised, foreign `+…` accepted; name 2–80 chars with a letter; address ≥ 15 chars with a 5-digit postcode | Fixed (test) |
| Slip is HEIC / PDF / empty / huge | Converted to JPEG ≤ 1 MB when picked; non-image, empty and undecodable HEIC rejected immediately with Thai message (previously a HEIC was uploaded raw as `.jpg`) | Fixed (test) |
| Slip upload to Drive fails | Order is still saved (customer already paid) with `flags` "สลิปอัปโหลดไม่สำเร็จ"; app shows "ระบบเก็บรูปสลิปไม่สำเร็จ — ส่งสลิปทาง LINE OA" on the success page | Fixed (codegs test; browser `?slip=0`) |
| Cart total or line price tampered / stale on server side | Order saved, mismatch written to `flags` (`K01 ราคาในตะกร้า 490 ≠ 590`, `ยอดรวม …`). Empty cart, no slip, no name/phone → rejected | Fixed (codegs test) |
| Drive folder missing or in trash | `driveFolder()` skips trashed folders, creates a new one, remembers id in Script Properties | Fixed (codegs test) |
| Phone loses leading 0 in sheet | Orders and Requests write phone as text (`'08…`) | Fixed |
| Customer text starting with `=`, `+`, `-`, `@` | Prefixed with `'` so the sheet doesn't run it as a formula | Fixed (codegs test) |

## Track

| Case | Behaviour now | Status |
|---|---|---|
| Unknown order id | "ไม่พบออเดอร์นี้ …" | Fixed |
| Badly formed id (not `HL…`) | Answered "ไม่พบ" without a server call; lower-case / spaces normalised (server also case-insensitive) | Fixed (codegs test) |
| Lookup fails (network / outdated) | Error message instead of a silent unhandled rejection; "กำลังตรวจสอบ..." while loading; only the latest lookup is shown | Fixed (browser) |
| `REQ-` id typed into track | Forwards to `#/request/REQ-…` | Accepted (already) |
| Order id is guessable (8 hex) and the response had name, phone, address, slip URL | Public response now masks phone to last 4, first name only, no address / LINE / note / slip URL (track page never showed them) | Fixed (codegs test) |

## Photo request

| Case | Behaviour now | Status |
|---|---|---|
| 0 photos / > 5 photos | Client: "แนบรูปสินค้าอย่างน้อย 1 รูป" / keeps first 5 and says so. Server rejects 0 or > 5, and any photo > ~2 MB base64 | Fixed (codegs test) |
| Non-image, empty, HEIC the browser can't decode, image still > 1 MB after compression | Each file gets its own Thai message (all problems listed, not just the last) | Fixed (test) |
| Some photos fail to upload to Drive | Request saved with the photos that worked; `adminNote` "รูปอัปโหลดได้ n/m" | Fixed |
| All photos fail / Drive down | `{error:'server'}` "อัปโหลดรูปไม่สำเร็จ … หรือส่งรูปทาง LINE OA" | Fixed (codegs test) |
| Invalid link (`javascript:` etc.) | Client rejects; server drops non-http(s) links | Fixed (test) |
| qty out of range | Clamped 1–99 server side | Fixed |
| Request id collision | Retries, widens to 5 chars after 20 collisions | Fixed |
| Requests tab missing | Created inside the lock on first request; GET / accept never create it (return "ไม่พบ" / unavailable) | Fixed (codegs test) |
| Unknown or malformed REQ id | Malformed → "ไม่พบคำขอ" without a server call; unknown → same after lookup; lower-case accepted | Fixed (codegs test) |
| Quote expires while the page is open | `useNow` ticks every 15 s and on tab focus; status flips to "ราคาหมดอายุ", confirm button disappears; confirm also re-checks time before calling the server | Fixed (unit `requestIsExpired`; not re-checked in browser — pane became unavailable) |
| Accept on already-accepted | `{ok:true}` → goes to checkout | Fixed (codegs test) |
| Accept on expired / ordered / unavailable / quote withdrawn (`new`) | Server answers `{ok:false, status}`; app shows the matching reason and reloads the request | Fixed (codegs test) |
| Admin sets `quoted` but leaves `quote` empty | Customer sees "รอแจ้งราคา" (can't accept a ฿0 quote) | Fixed (codegs test) |
| Admin re-quotes after expiry (edits status/price) | `onEdit` starts a new `quoteValidHours` window instead of keeping the old past date | Fixed (codegs test) |
| Accepted but never paid | Accepted quotes also expire at `quoteExpiresAt` (policy: "ราคาฝากหาหมดอายุ คิดราคาใหม่เสมอ"); ordered never expires | Fixed — Owner: confirm |
| Cart holds a request line whose quote has since expired / was ordered on another device / became unavailable / price changed | Same cart check as catalog lines: expired / ordered / unavailable / missing / withdrawn block checkout; price change updates the line | Fixed (test; browser) |
| Order contains an expired request anyway (raced) | Order saved, request marked `ordered`, `flags` "REQ-… ราคาหมดอายุก่อนจ่าย" for the admin | Fixed (codegs test) |

## Not covered / known limits

- `onEdit` is a simple trigger and does not take the script lock; two admins editing the same row at once is not guarded.
- The code paths above ran in node against fakes, not in real Apps Script. First real run after redeploy should be a test order and a test request.
- No browser check of the request page's file picker on iOS/Android (HEIC handling depends on the phone's browser).

## Owner actions

1. Paste `apps-script/Code.gs`, Deploy → Manage deployments → **New version** (same URL). Approve the new scope prompt (Script Properties / Drive).
2. Orders tab: nothing to type — on the first new order the script writes the missing `lineId` header (col K) and appends `clientRef`, `flags` headers. Check `flags` when reviewing slips.
3. Requests tab: `clientRef` header is appended automatically.
4. Make sure Settings has `accountNumber` or `promptpay` — checkout is now blocked when both are empty.
