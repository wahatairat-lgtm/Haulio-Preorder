import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ApiError, cachedSettings, errorMessage, fetchSettings, newClientRef, submitRequest } from '../lib/api'
import { blobToBase64, compressPhoto } from '../lib/compress'
import { linkError, nameError, normalizePhone, phoneError } from '../lib/validate'
import { myRequestIds, rememberRequestId } from '../lib/requests'
import { CATEGORY_LABEL, openCategories } from '../lib/rounds'
import type { Category, Schedule } from '../types'
import { Button, Card, Icon, IconButton, QuantityStepper, SegmentedButton, TextArea, TextField, TopAppBar } from '../ui'

const MAX_PHOTOS = 5

interface Photo {
  id: string
  blob: Blob
  url: string
}

export default function RequestPage() {
  const navigate = useNavigate()
  const [photos, setPhotos] = useState<Photo[]>([])
  const [preparing, setPreparing] = useState(false)
  const [title, setTitle] = useState('')
  const [link, setLink] = useState('')
  const [note, setNote] = useState('')
  const [schedule, setSchedule] = useState<Schedule | null>(() => cachedSettings()?.schedule ?? null)
  useEffect(() => {
    fetchSettings()
      .then((s) => setSchedule(s.schedule))
      .catch(() => {})
  }, [])
  // ฝากหาได้เฉพาะประเทศที่เปิดรอบอยู่ (ปิดรอบแล้วไม่ให้เลือก)
  const openCats = openCategories(schedule)
  const [pickedCountry, setCountry] = useState<Category | null>(null)
  const country: Category = pickedCountry && openCats.includes(pickedCountry) ? pickedCountry : openCats[0]
  const [qty, setQty] = useState(1)
  const [options, setOptions] = useState('')
  const [lineName, setLineName] = useState('')
  const [phone, setPhone] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [recent] = useState(myRequestIds)
  const [showLine, setShowLine] = useState(false)
  const lineOaUrl = cachedSettings()?.lineOaUrl ?? ''
  // กันกดส่งซ้ำเร็วๆ + รหัสอ้างอิงเดิมเมื่อกดส่งซ้ำหลังเน็ตหลุด (เซิร์ฟเวอร์ไม่สร้างคำขอซ้ำ)
  const submittingRef = useRef(false)
  const clientRef = useRef(newClientRef())
  const photosRef = useRef(photos)
  useEffect(() => {
    photosRef.current = photos
  }, [photos])

  // คืนหน่วยความจำของรูปพรีวิวตอนออกจากหน้า
  useEffect(() => () => photosRef.current.forEach((p) => URL.revokeObjectURL(p.url)), [])

  async function addFiles(files: FileList | null) {
    if (!files?.length) return
    setError('')
    const room = MAX_PHOTOS - photos.length
    const picked = Array.from(files).slice(0, room)
    const problems: string[] = []
    if (files.length > room) problems.push(`แนบได้สูงสุด ${MAX_PHOTOS} รูป (ใช้ ${room} รูปแรก)`)
    setPreparing(true)
    const added: Photo[] = []
    for (const file of picked) {
      try {
        const blob = await compressPhoto(file)
        added.push({ id: newClientRef(), blob, url: URL.createObjectURL(blob) })
      } catch (e) {
        problems.push(e instanceof Error ? e.message : `แนบรูป ${file.name} ไม่สำเร็จ`)
      }
    }
    setPhotos((prev) => {
      const next = [...prev, ...added]
      next.slice(MAX_PHOTOS).forEach((p) => URL.revokeObjectURL(p.url))
      return next.slice(0, MAX_PHOTOS)
    })
    setPreparing(false)
    if (problems.length) setError(problems.join(' · '))
  }

  function removePhoto(id: string) {
    setPhotos((prev) => {
      const p = prev.find((x) => x.id === id)
      if (p) URL.revokeObjectURL(p.url)
      return prev.filter((x) => x.id !== id)
    })
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (submittingRef.current) return
    setError('')
    setShowLine(false)
    if (photos.length === 0) {
      setError('แนบรูปสินค้าอย่างน้อย 1 รูป')
      return
    }
    const fieldError =
      (title.trim() ? null : 'กรอกชื่อสินค้า / แบรนด์') ||
      (title.trim().length > 200 ? 'ชื่อสินค้ายาวเกินไป (ไม่เกิน 200 ตัวอักษร)' : null) ||
      linkError(link) ||
      nameError(lineName, 'ชื่อ LINE') ||
      phoneError(phone)
    if (fieldError) {
      setError(fieldError)
      return
    }
    submittingRef.current = true
    setSubmitting(true)
    try {
      const encoded = await Promise.all(photos.map(async (p) => ({ base64: await blobToBase64(p.blob) })))
      const id = await submitRequest({
        photos: encoded,
        link: link.trim(),
        title: title.trim(),
        note: note.trim(),
        country,
        qty,
        options: options.trim(),
        lineName: lineName.trim(),
        phone: normalizePhone(phone) ?? phone.trim(),
        clientRef: clientRef.current,
      })
      rememberRequestId(id)
      navigate(`/request/${id}?new=1`, { replace: true })
    } catch (e) {
      const unsure = e instanceof ApiError && (e.kind === 'timeout' || e.kind === 'network')
      setShowLine(e instanceof ApiError && (e.kind === 'outdated' || e.kind === 'server'))
      setError(
        unsure
          ? `${e.message} — ข้อมูลที่กรอกยังอยู่ กดส่งอีกครั้งได้ ระบบจะไม่สร้างคำขอซ้ำ`
          : errorMessage(e, 'ส่งคำขอไม่สำเร็จ ข้อมูลที่กรอกยังอยู่ ลองกดส่งอีกครั้ง'),
      )
    } finally {
      submittingRef.current = false
      setSubmitting(false)
    }
  }

  return (
    <div className="flex flex-1 flex-col">
      <TopAppBar title="ฝากหาสินค้า" />
      <form className="flex flex-1 flex-col gap-4 px-4 pb-6 pt-2" onSubmit={handleSubmit}>
        <Card variant="tonal" className="p-4 text-sm leading-relaxed">
          <p className="font-semibold">ไม่เจอของที่อยากได้ในร้าน?</p>
          <p className="mt-1 opacity-90">ส่งรูปสินค้าจาก{openCats.map((c) => CATEGORY_LABEL[c]).join('/')}มาได้เลย ร้านจะหาของและแจ้งราคา (รวมค่าส่งถึงไทยแล้ว) ภายใน 24 ชม. ให้กดยืนยันก่อนสั่ง</p>
        </Card>

        {recent.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-on-surface-variant">คำขอของฉัน:</span>
            {recent.map((id) => (
              <Link key={id} to={`/request/${id}`} className="rounded-full border border-outline-variant px-3 py-1 font-mono text-xs text-on-surface active:bg-on-surface/10">
                {id}
              </Link>
            ))}
          </div>
        )}

        <section>
          <p className="mb-2 text-sm font-medium text-on-surface">
            รูปสินค้า <span className="text-error">*</span>
            <span className="ml-1 font-normal text-on-surface-variant">
              ({photos.length}/{MAX_PHOTOS})
            </span>
          </p>
          <div className="grid grid-cols-3 gap-2">
            {photos.map((p, i) => (
              <div key={p.id} className="relative aspect-square overflow-hidden rounded-md border border-outline-variant">
                <img src={p.url} alt={`รูปที่ ${i + 1}`} className="h-full w-full object-cover" />
                <IconButton
                  size="sm"
                  icon="close"
                  label={`ลบรูปที่ ${i + 1}`}
                  variant="filled"
                  className="absolute right-1 top-1"
                  onClick={() => removePhoto(p.id)}
                />
              </div>
            ))}
            {photos.length < MAX_PHOTOS && (
              <label className="flex aspect-square cursor-pointer flex-col items-center justify-center gap-1 rounded-md border border-dashed border-outline text-xs text-on-surface-variant active:bg-on-surface/5">
                <Icon name="camera" size={26} className="text-primary" />
                <span>{preparing ? 'กำลังเตรียมรูป...' : 'แนบรูป'}</span>
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  disabled={preparing}
                  className="sr-only"
                  onChange={(e) => {
                    addFiles(e.target.files)
                    e.target.value = ''
                  }}
                />
              </label>
            )}
          </div>
          <p className="mt-1 px-1 text-xs text-on-surface-variant">แคปจาก IG / เว็บร้าน / รูปถ่ายของจริง ได้สูงสุด {MAX_PHOTOS} รูป</p>
        </section>

        <TextField required label="ชื่อสินค้า / แบรนด์" value={title} onChange={(e) => setTitle(e.target.value)} />
        <TextField
          type="url"
          inputMode="url"
          label="ลิงก์สินค้า (ถ้ามี)"
          autoCapitalize="none"
          autoCorrect="off"
          value={link}
          onChange={(e) => setLink(e.target.value)}
        />

        {openCats.length > 1 && (
          <div className="space-y-2">
            <p className="text-sm font-medium text-on-surface">ซื้อจากประเทศ</p>
            <SegmentedButton options={openCats.map((c) => ({ value: c, label: CATEGORY_LABEL[c] }))} value={country} onChange={setCountry} />
          </div>
        )}

        <div className="flex items-center justify-between">
          <span className="text-sm font-medium text-on-surface">จำนวน</span>
          <QuantityStepper value={qty} onChange={(n) => setQty(Math.min(99, Math.max(1, n)))} />
        </div>

        <TextField label="ตัวเลือก (สี / ไซส์ / กลิ่น)" value={options} onChange={(e) => setOptions(e.target.value)} />
        <TextArea label="รายละเอียดเพิ่มเติม (ไม่บังคับ)" value={note} onChange={(e) => setNote(e.target.value)} />

        <TextField
          required
          label="ชื่อ LINE"
          supporting="ใช้หาแชทของคุณใน LINE OA ตอนแจ้งราคา"
          value={lineName}
          onChange={(e) => setLineName(e.target.value)}
        />
        <TextField required type="tel" inputMode="tel" autoComplete="tel" label="เบอร์โทรศัพท์" value={phone} onChange={(e) => setPhone(e.target.value)} />

        {error && (
          <p role="alert" className="text-sm text-error">
            {error}
          </p>
        )}
        {showLine && lineOaUrl && (
          <a href={lineOaUrl} target="_blank" rel="noreferrer" className="block">
            <Button full variant="outlined" icon="chat">
              ส่งรูปทาง LINE OA แทน
            </Button>
          </a>
        )}

        <Button type="submit" full disabled={submitting || preparing} className="mt-auto">
          {submitting ? 'กำลังส่งคำขอ...' : 'ส่งคำขอให้ร้านหาราคา'}
        </Button>
      </form>
    </div>
  )
}
