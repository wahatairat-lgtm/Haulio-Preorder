import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ApiError, cachedSettings, errorMessage, fetchSettings, newClientRef, submitRequest } from '../lib/api'
import { blobToBase64, compressPhoto } from '../lib/compress'
import { linkError, nameError, normalizePhone, phoneError } from '../lib/validate'
import { myRequestIds, rememberRequestId } from '../lib/requests'
import { CATEGORY_LABEL, openCategories } from '../lib/rounds'
import type { Category, Schedule } from '../types'
import { Button, Card, Icon, IconButton, QuantityStepper, SegmentedButton, TextArea, TextField, TopAppBar } from '../ui'

const MAX_PHOTOS = 5 // ต่อชิ้น
const MAX_ITEMS = 5
const MAX_TOTAL_PHOTOS = 10 // ต่อการส่ง 1 ครั้ง (อัปโหลดทีเดียว ไม่ให้ช้าเกิน)

interface Photo {
  id: string
  blob: Blob
  url: string
}

interface ItemDraft {
  key: string
  photos: Photo[]
  title: string
  link: string
  qty: number
  options: string
}

const emptyItem = (): ItemDraft => ({ key: newClientRef(), photos: [], title: '', link: '', qty: 1, options: '' })

export default function RequestPage() {
  const navigate = useNavigate()
  const [items, setItems] = useState<ItemDraft[]>(() => [emptyItem()])
  const [preparing, setPreparing] = useState<string | null>(null)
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
  const itemsRef = useRef(items)
  useEffect(() => {
    itemsRef.current = items
  }, [items])
  const totalPhotos = items.reduce((n, it) => n + it.photos.length, 0)

  // คืนหน่วยความจำของรูปพรีวิวตอนออกจากหน้า
  useEffect(() => () => itemsRef.current.forEach((it) => it.photos.forEach((p) => URL.revokeObjectURL(p.url))), [])

  // แก้รายการ = คำขอใหม่ (ถ้าส่งไม่สำเร็จแล้วแก้ของ ไม่ควรได้รหัสเดิมกลับมา)
  function update(key: string, patch: Partial<ItemDraft>) {
    clientRef.current = newClientRef()
    setItems((prev) => prev.map((it) => (it.key === key ? { ...it, ...patch } : it)))
  }

  async function addFiles(key: string, files: FileList | null) {
    const item = items.find((it) => it.key === key)
    if (!files?.length || !item) return
    setError('')
    const room = Math.min(MAX_PHOTOS - item.photos.length, MAX_TOTAL_PHOTOS - totalPhotos)
    const picked = Array.from(files).slice(0, Math.max(0, room))
    const problems: string[] = []
    if (files.length > room) {
      problems.push(
        room <= 0
          ? `แนบรูปรวมได้สูงสุด ${MAX_TOTAL_PHOTOS} รูปต่อครั้ง`
          : `ชิ้นนี้แนบได้อีก ${room} รูป (ไม่เกิน ${MAX_PHOTOS} รูป/ชิ้น · ${MAX_TOTAL_PHOTOS} รูป/ครั้ง)`,
      )
    }
    setPreparing(key)
    const added: Photo[] = []
    for (const file of picked) {
      try {
        const blob = await compressPhoto(file)
        added.push({ id: newClientRef(), blob, url: URL.createObjectURL(blob) })
      } catch (e) {
        problems.push(e instanceof Error ? e.message : `แนบรูป ${file.name} ไม่สำเร็จ`)
      }
    }
    clientRef.current = newClientRef()
    setItems((prev) => prev.map((it) => (it.key === key ? { ...it, photos: [...it.photos, ...added].slice(0, MAX_PHOTOS) } : it)))
    setPreparing(null)
    if (problems.length) setError(problems.join(' · '))
  }

  function removePhoto(key: string, id: string) {
    const p = items.find((it) => it.key === key)?.photos.find((x) => x.id === id)
    if (p) URL.revokeObjectURL(p.url)
    update(key, { photos: (items.find((it) => it.key === key)?.photos ?? []).filter((x) => x.id !== id) })
  }

  function addItem() {
    clientRef.current = newClientRef()
    setItems((prev) => (prev.length >= MAX_ITEMS ? prev : [...prev, emptyItem()]))
  }

  function removeItem(key: string) {
    items.find((it) => it.key === key)?.photos.forEach((p) => URL.revokeObjectURL(p.url))
    clientRef.current = newClientRef()
    setItems((prev) => prev.filter((it) => it.key !== key))
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (submittingRef.current) return
    setError('')
    setShowLine(false)
    const many = items.length > 1
    const itemError = items
      .map((it, n) => {
        const label = many ? `ชิ้นที่ ${n + 1}: ` : ''
        const err =
          (it.photos.length === 0 ? 'แนบรูปสินค้าอย่างน้อย 1 รูป' : null) ||
          (it.title.trim() ? null : 'กรอกชื่อสินค้า / แบรนด์') ||
          (it.title.trim().length > 200 ? 'ชื่อสินค้ายาวเกินไป (ไม่เกิน 200 ตัวอักษร)' : null) ||
          linkError(it.link)
        return err ? label + err : null
      })
      .find(Boolean)
    const fieldError = itemError || nameError(lineName, 'ชื่อ LINE') || phoneError(phone)
    if (fieldError) {
      setError(fieldError)
      return
    }
    submittingRef.current = true
    setSubmitting(true)
    try {
      const encoded = await Promise.all(
        items.map(async (it) => ({
          photos: await Promise.all(it.photos.map(async (p) => ({ base64: await blobToBase64(p.blob) }))),
          link: it.link.trim(),
          title: it.title.trim(),
          qty: it.qty,
          options: it.options.trim(),
        })),
      )
      const ids = await submitRequest({
        items: encoded,
        note: note.trim(),
        country,
        lineName: lineName.trim(),
        phone: normalizePhone(phone) ?? phone.trim(),
        clientRef: clientRef.current,
      })
      ;[...ids].reverse().forEach(rememberRequestId)
      const set = ids.length > 1 ? `&set=${ids.join(',')}` : ''
      navigate(`/request/${ids[0]}?new=1${set}`, { replace: true })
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

        {items.map((it, n) => (
          <Card key={it.key} className="space-y-4 p-4">
            <div className="flex items-center justify-between">
              <p className="font-semibold text-on-surface">{items.length > 1 ? `ชิ้นที่ ${n + 1}` : 'สินค้าที่อยากได้'}</p>
              {items.length > 1 && (
                <IconButton size="sm" icon="delete" label={`ลบชิ้นที่ ${n + 1}`} onClick={() => removeItem(it.key)} />
              )}
            </div>
            <section>
              <p className="mb-2 text-sm font-medium text-on-surface">
                รูปสินค้า <span className="text-error">*</span>
                <span className="ml-1 font-normal text-on-surface-variant">
                  ({it.photos.length}/{MAX_PHOTOS})
                </span>
              </p>
              <div className="grid grid-cols-3 gap-2">
                {it.photos.map((p, i) => (
                  <div key={p.id} className="relative aspect-square overflow-hidden rounded-md border border-outline-variant">
                    <img src={p.url} alt={`รูปที่ ${i + 1}`} className="h-full w-full object-cover" />
                    <IconButton
                      size="sm"
                      icon="close"
                      label={`ลบรูปที่ ${i + 1}`}
                      variant="filled"
                      className="absolute right-1 top-1"
                      onClick={() => removePhoto(it.key, p.id)}
                    />
                  </div>
                ))}
                {it.photos.length < MAX_PHOTOS && totalPhotos < MAX_TOTAL_PHOTOS && (
                  <label className="flex aspect-square cursor-pointer flex-col items-center justify-center gap-1 rounded-md border border-dashed border-outline text-xs text-on-surface-variant active:bg-on-surface/5">
                    <Icon name="camera" size={26} className="text-primary" />
                    <span>{preparing === it.key ? 'กำลังเตรียมรูป...' : 'แนบรูป'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      disabled={preparing !== null}
                      className="sr-only"
                      onChange={(e) => {
                        addFiles(it.key, e.target.files)
                        e.target.value = ''
                      }}
                    />
                  </label>
                )}
              </div>
              {n === 0 && <p className="mt-1 px-1 text-xs text-on-surface-variant">แคปจาก IG / เว็บร้าน / รูปถ่ายของจริง</p>}
            </section>

            <TextField required label="ชื่อสินค้า / แบรนด์" value={it.title} onChange={(e) => update(it.key, { title: e.target.value })} />
            <TextField
              type="url"
              inputMode="url"
              label="ลิงก์สินค้า (ถ้ามี)"
              autoCapitalize="none"
              autoCorrect="off"
              value={it.link}
              onChange={(e) => update(it.key, { link: e.target.value })}
            />
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-on-surface">จำนวน</span>
              <QuantityStepper value={it.qty} onChange={(q) => update(it.key, { qty: Math.min(99, Math.max(1, q)) })} />
            </div>
            <TextField label="ตัวเลือก (สี / ไซส์ / กลิ่น)" value={it.options} onChange={(e) => update(it.key, { options: e.target.value })} />
          </Card>
        ))}

        {items.length < MAX_ITEMS && (
          <Button variant="outlined" icon="add" full onClick={addItem} disabled={totalPhotos >= MAX_TOTAL_PHOTOS}>
            เพิ่มอีกชิ้น ({items.length}/{MAX_ITEMS})
          </Button>
        )}
        <p className="-mt-2 px-1 text-xs text-on-surface-variant">
          ฝากหาได้ครั้งละ {MAX_ITEMS} ชิ้น ต่างแบรนด์ได้ · รูปรวม {totalPhotos}/{MAX_TOTAL_PHOTOS} · ร้านแจ้งราคาแยกทีละชิ้น
        </p>

        {openCats.length > 1 && (
          <div className="space-y-2">
            <p className="text-sm font-medium text-on-surface">ซื้อจากประเทศ</p>
            <SegmentedButton options={openCats.map((c) => ({ value: c, label: CATEGORY_LABEL[c] }))} value={country} onChange={setCountry} />
          </div>
        )}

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

        <Button type="submit" full disabled={submitting || preparing !== null} className="mt-auto">
          {submitting ? 'กำลังส่งคำขอ...' : items.length > 1 ? `ส่งคำขอ ${items.length} ชิ้นให้ร้านหาราคา` : 'ส่งคำขอให้ร้านหาราคา'}
        </Button>
      </form>
    </div>
  )
}
