import { useMemo, useRef, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { useCart } from '../context/CartContext'
import { useCartCheck } from '../hooks/useCartCheck'
import { ApiError, errorMessage, newClientRef, submitOrder } from '../lib/api'
import { cartCategories } from '../lib/cartCheck'
import { blobToBase64, compressPhoto } from '../lib/compress'
import { baht } from '../lib/format'
import { CHECKOUT_ACK, POLICY } from '../lib/policy'
import { promptPayPayload } from '../lib/promptpay'
import { addressError, lineIdError, nameError, normalizePhone, phoneError } from '../lib/validate'
import type { BankInfo } from '../types'
import PromptPayQr from '../components/PromptPayQr'
import { Button, Card, Icon, TextArea, TextField, TopAppBar } from '../ui'

const DEFAULT_BANK: BankInfo = {
  bankName: 'กำลังโหลดข้อมูลบัญชี...',
  accountName: '-',
  accountNumber: '-',
}

export default function CheckoutPage() {
  const { items, total, clear } = useCart()
  const navigate = useNavigate()
  const check = useCartCheck()
  const bank: BankInfo = check.settings?.bank ?? DEFAULT_BANK
  // โหลดเลขบัญชีไม่ได้ หรือร้านยังไม่ได้กรอกใน Settings → ห้ามให้โอน/ส่งออเดอร์
  const bankMissing = check.settingsMissing || (!!check.settings && !bank.accountNumber.trim() && !bank.promptpay?.trim())
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [lineId, setLineId] = useState('')
  const [address, setAddress] = useState('')
  const [note, setNote] = useState('')
  const [slip, setSlip] = useState<File | null>(null)
  const [slipBlob, setSlipBlob] = useState<Blob | null>(null)
  const [slipPreparing, setSlipPreparing] = useState(false)
  // กันกดยืนยันซ้ำเร็วๆ ก่อน state อัปเดต + รหัสอ้างอิงเดิมเมื่อกดส่งซ้ำหลังเน็ตหลุด (เซิร์ฟเวอร์ไม่สร้างออเดอร์ซ้ำ)
  const submittingRef = useRef(false)
  const clientRef = useRef(newClientRef())
  const [preview, setPreview] = useState<string>('')
  const [submitting, setSubmitting] = useState(false)
  const [progress, setProgress] = useState('')
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)
  const [agreed, setAgreed] = useState(false)
  const qrPayload = useMemo(() => (bank.promptpay ? promptPayPayload(bank.promptpay, total) : null), [bank.promptpay, total])

  const categories = useMemo(() => cartCategories(items, check.products), [items, check.products])

  async function handleFile(file: File | null) {
    setError('')
    if (preview) URL.revokeObjectURL(preview)
    setSlip(null)
    setSlipBlob(null)
    setPreview('')
    if (!file) return
    setSlipPreparing(true)
    try {
      // ย่อ/แปลงเป็น JPEG ตอนเลือกเลย — HEIC/ไฟล์ที่ไม่ใช่รูปจะแจ้งทันที ไม่ใช่ตอนกดยืนยัน
      const blob = await compressPhoto(file)
      setSlip(file)
      setSlipBlob(blob)
      setPreview(URL.createObjectURL(blob))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'แนบสลิปไม่สำเร็จ ลองเลือกรูปใหม่')
    } finally {
      setSlipPreparing(false)
    }
  }

  async function copyAccount() {
    try {
      await navigator.clipboard.writeText(bank.accountNumber)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // clipboard ใช้ไม่ได้ในบางเบราว์เซอร์ — ผู้ใช้ยังคัดลอกเองได้
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (submittingRef.current) return
    setError('')
    const fieldError =
      nameError(name, 'ชื่อ-นามสกุล') || phoneError(phone) || lineIdError(lineId) || addressError(address)
    if (fieldError) {
      setError(fieldError)
      return
    }
    if (check.blocking) {
      setError('มีสินค้าในตะกร้าที่สั่งไม่ได้แล้ว กลับไปที่ตะกร้าเพื่อลบออกก่อน')
      return
    }
    if (bankMissing) {
      setError('ยังไม่มีข้อมูลบัญชีสำหรับโอน ทัก LINE OA ของร้านก่อนโอนเงิน')
      return
    }
    if (!slip || !slipBlob) {
      setError(slipPreparing ? 'รอเตรียมรูปสลิปสักครู่' : 'แนบรูปสลิปโอนเงินก่อนยืนยัน')
      return
    }
    submittingRef.current = true
    setSubmitting(true)
    try {
      setProgress('กำลังเตรียมรูปสลิป...')
      const slipBase64 = await blobToBase64(slipBlob)
      setProgress('กำลังส่งออเดอร์...')

      const result = await submitOrder({
        items,
        total,
        customerName: name.trim().replace(/\s+/g, ' '),
        customerPhone: normalizePhone(phone) ?? phone.trim(),
        lineId: lineId.trim(),
        address: address.trim(),
        note: note.trim(),
        slipBase64,
        slipFileName: slip.name.replace(/\.[^.]+$/, '') + '.jpg',
        clientRef: clientRef.current,
      })

      clear()
      navigate(`/order/${result.orderId}${result.slipSaved ? '' : '?slip=0'}`, { replace: true })
    } catch (e) {
      const unsure = e instanceof ApiError && (e.kind === 'timeout' || e.kind === 'network')
      setError(
        unsure
          ? `${e.message} — ข้อมูลที่กรอกยังอยู่ กดยืนยันอีกครั้งได้ ระบบจะไม่สร้างออเดอร์ซ้ำ`
          : errorMessage(e, 'ส่งออเดอร์ไม่สำเร็จ ข้อมูลที่กรอกยังอยู่ ลองกดยืนยันอีกครั้ง'),
      )
    } finally {
      submittingRef.current = false
      setSubmitting(false)
      setProgress('')
    }
  }

  if (items.length === 0) {
    return (
      <div className="flex flex-1 flex-col">
        <TopAppBar title="ชำระเงิน" onBack={() => navigate('/cart')} />
        <div className="flex flex-col items-center gap-3 pt-12 text-center text-sm text-on-surface-variant">
          <p>ตะกร้ายังว่างอยู่</p>
          <Button variant="outlined" className="h-10" onClick={() => navigate('/')}>
            ไปเลือกสินค้า
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div className="flex flex-1 flex-col">
      <TopAppBar title="ชำระเงิน" onBack={() => navigate('/cart')} />

      <form className="flex flex-1 flex-col gap-4 px-4 pb-6 pt-2" onSubmit={handleSubmit}>
        {check.blocking && (
          <Card variant="outlined" className="space-y-2 border-error p-4 text-sm text-error" role="alert">
            <p>มีสินค้าในตะกร้าที่สั่งไม่ได้แล้ว (หมด / ปิดรับ / ราคาฝากหาหมดอายุ) ลบออกก่อนโอนเงิน</p>
            <Button variant="outlined" className="h-9" onClick={() => navigate('/cart')}>
              กลับไปที่ตะกร้า
            </Button>
          </Card>
        )}

        {categories.length > 0 && check.settings?.schedule && (
          <div className="space-y-0.5 px-1 text-xs text-on-surface-variant">
            {categories.map((c) => {
              const r = check.settings!.schedule[c]
              return r?.shipDate ? (
                <p key={c}>
                  สินค้า{c === 'kr' ? 'เกาหลี' : 'ญี่ปุ่น'} จัดส่งประมาณ {r.shipDate}
                </p>
              ) : null
            })}
            {categories.length > 1 && <p>สินค้าเกาหลีและญี่ปุ่นมาคนละรอบ อาจได้รับไม่พร้อมกัน</p>}
          </div>
        )}

        {bankMissing ? (
          <Card variant="outlined" className="space-y-2 p-4 text-sm" role="alert">
            <p className="font-medium text-error">
              {check.settingsMissing ? 'โหลดเลขบัญชีไม่ได้ ตรวจอินเทอร์เน็ตแล้วลองใหม่' : 'ร้านยังไม่ได้ใส่เลขบัญชี ทัก LINE OA ก่อนโอนเงิน'}
            </p>
            {check.settingsMissing && (
              <Button variant="outlined" className="h-9" onClick={() => window.location.reload()}>
                ลองใหม่
              </Button>
            )}
          </Card>
        ) : (
        <Card variant="tonal" className="space-y-1 p-4 text-sm">
          <p className="text-xs font-medium opacity-80">โอนเงินเข้าบัญชี</p>
          <p className="text-base font-semibold">{bank.bankName}</p>
          <p>ชื่อบัญชี: {bank.accountName}</p>
          <div className="flex items-center justify-between gap-2">
            <p>เลขบัญชี: <span className="font-semibold tabular-nums">{bank.accountNumber}</span></p>
            <Button variant="text" className="h-8 px-3 text-on-primary-container" onClick={copyAccount}>
              {copied ? 'คัดลอกแล้ว' : 'คัดลอก'}
            </Button>
          </div>
          {bank.promptpay && (
            <p>
              พร้อมเพย์: <span className="font-semibold tabular-nums">{bank.promptpay}</span>
            </p>
          )}
          <p className="pt-2 text-xl font-bold">ยอดที่ต้องโอน {baht(total)}</p>
        </Card>
        )}

        {qrPayload && !bankMissing && <PromptPayQr payload={qrPayload} amount={total} accountName={bank.accountName} />}

        <TextField required autoComplete="name" label="ชื่อ-นามสกุล" value={name} onChange={(e) => setName(e.target.value)} />
        <TextField required type="tel" inputMode="tel" autoComplete="tel" label="เบอร์โทรศัพท์" value={phone} onChange={(e) => setPhone(e.target.value)} />
        <TextField required label="LINE ID" supporting="ใช้ติดต่อเรื่องออเดอร์และการจัดส่ง" autoCapitalize="none" autoCorrect="off" value={lineId} onChange={(e) => setLineId(e.target.value)} />
        <TextArea required label="ที่อยู่จัดส่ง" value={address} onChange={(e) => setAddress(e.target.value)} />
        <TextField label="หมายเหตุ (ไม่บังคับ)" value={note} onChange={(e) => setNote(e.target.value)} />

        <p className="-mb-2 px-1 text-xs text-on-surface-variant">{POLICY.slip}</p>
        <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-outline p-5 text-sm text-on-surface-variant active:bg-on-surface/5">
          {preview ? (
            <img src={preview} alt="สลิปโอนเงิน" className="max-h-56 rounded-md object-contain" />
          ) : (
            <>
              <Icon name="upload" size={28} className="text-primary" />
              <span>แตะเพื่อแนบรูปสลิปโอนเงิน *</span>
            </>
          )}
          {slipPreparing && <span>กำลังเตรียมรูปสลิป...</span>}
          <input
            type="file"
            accept="image/*"
            className="sr-only"
            onChange={(e) => {
              handleFile(e.target.files?.[0] ?? null)
              e.target.value = ''
            }}
          />
        </label>

        <label className="flex items-start gap-3 text-sm leading-relaxed text-on-surface">
          <input
            required
            type="checkbox"
            checked={agreed}
            onChange={(e) => setAgreed(e.target.checked)}
            onInvalid={(e) => e.currentTarget.setCustomValidity('ติ๊กรับทราบก่อนยืนยันสั่งซื้อ')}
            onInput={(e) => e.currentTarget.setCustomValidity('')}
            className="mt-0.5 size-5 flex-none accent-primary"
          />
          <span>
            {CHECKOUT_ACK} <span className="text-error">*</span>
          </span>
        </label>

        {error && (
          <p role="alert" className="text-sm text-error">
            {error}
          </p>
        )}

        <Button type="submit" full disabled={submitting || slipPreparing || check.blocking || bankMissing || !check.settings} className="mt-auto">
          {submitting ? progress || 'กำลังส่งออเดอร์...' : `ยืนยันสั่งซื้อ ${baht(total)}`}
        </Button>
      </form>
    </div>
  )
}
