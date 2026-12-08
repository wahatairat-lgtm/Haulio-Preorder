import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useCart } from '../context/CartContext'
import { useNow } from '../hooks/useNow'
import { acceptRequest, cachedSettings, errorMessage, fetchRequest, fetchSettings } from '../lib/api'
import { requestIsExpired } from '../lib/cartCheck'
import { baht } from '../lib/format'
import { formatThaiDateTime, isRequestId, REQUEST_STATUS } from '../lib/requests'
import type { CustomerRequest, RequestStatus } from '../types'
import { Button, Card, Icon, ProductImage, TopAppBar } from '../ui'

const COUNTRY_TH = { kr: 'เกาหลี', jp: 'ญี่ปุ่น' } as const

/** เหตุที่กดยืนยันไม่ได้ ตามสถานะจริงที่เซิร์ฟเวอร์ตอบกลับ */
const ACCEPT_FAIL: Partial<Record<RequestStatus, string>> = {
  expired: 'ราคานี้หมดเวลาแล้ว ทัก LINE OA ให้ร้านเช็คราคาใหม่',
  ordered: 'คำขอนี้สั่งซื้อไปแล้ว เช็คสถานะออเดอร์ได้ที่หน้า “เช็คสถานะ”',
  unavailable: 'ขออภัย ร้านหาสินค้านี้ไม่ได้แล้ว',
  new: 'ร้านกำลังคิดราคาใหม่ รอแจ้งราคาอีกครั้ง',
}

export default function RequestStatusPage() {
  const { requestId = '' } = useParams()
  const [searchParams] = useSearchParams()
  const justSent = searchParams.get('new') === '1'
  // ส่งหลายชิ้นพร้อมกัน → รหัสทุกชิ้น (ชิ้นแรกคือหน้านี้)
  const sentSet = (searchParams.get('set') ?? '').split(',').filter(isRequestId)
  const navigate = useNavigate()
  const { addRequestItem } = useCart()
  // เก็บคู่กับรหัส: เปลี่ยนรหัสใน URL แล้วไม่โชว์ข้อมูลของคำขอก่อนหน้าค้างไว้
  const [loaded, setLoaded] = useState<{ id: string; request: CustomerRequest | null; error?: string }>()
  const request = loaded?.id === requestId ? loaded.request : undefined
  const loadError = loaded?.id === requestId ? (loaded.error ?? '') : ''
  const setRequest = (r: CustomerRequest) => setLoaded({ id: requestId, request: r })
  const [lineOaUrl, setLineOaUrl] = useState(() => cachedSettings()?.lineOaUrl ?? '')
  const [accepting, setAccepting] = useState(false)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)
  const [reload, setReload] = useState(0)
  const acceptingRef = useRef(false)
  const now = useNow(15_000)

  useEffect(() => {
    let alive = true
    // รหัสผิดรูปแบบ (พิมพ์ผิด/ลิงก์ขาด) ไม่ต้องถามเซิร์ฟเวอร์
    const load = isRequestId(requestId) ? fetchRequest(requestId) : Promise.resolve(null)
    load
      .then((r) => alive && setLoaded({ id: requestId, request: r }))
      .catch((e) => alive && setLoaded({ id: requestId, request: null, error: errorMessage(e, 'โหลดคำขอไม่สำเร็จ ลองอีกครั้ง') }))
    fetchSettings()
      .then((s) => alive && setLineOaUrl(s.lineOaUrl ?? ''))
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [requestId, reload])

  // หน้าเปิดค้างไว้จนเลยเวลา → ถือว่าหมดอายุเหมือนฝั่ง Apps Script (useNow อัปเดตทุก 15 วิ / ตอนกลับมาที่แท็บ)
  const expired = request ? requestIsExpired(request, now) : false
  const status = request ? (expired ? 'expired' : request.status) : undefined
  const canOrder = request?.quote != null && (status === 'quoted' || status === 'accepted')

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(window.location.href.replace(/\?.*$/, ''))
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // clipboard ใช้ไม่ได้ — ลูกค้ายังจดรหัสเองได้
    }
  }

  async function confirmOrder() {
    if (!request || request.quote == null || acceptingRef.current) return
    if (requestIsExpired(request, Date.now())) {
      setRequest({ ...request, status: 'expired' })
      setError(ACCEPT_FAIL.expired!)
      return
    }
    setError('')
    acceptingRef.current = true
    setAccepting(true)
    try {
      if (status === 'quoted') {
        const res = await acceptRequest(request.id)
        if (!res.ok) {
          const next = res.status ?? 'expired'
          setError(ACCEPT_FAIL[next] ?? ACCEPT_FAIL.expired!)
          setRequest({ ...request, status: next })
          setReload((n) => n + 1) // ดึงสถานะจริงมาแสดง
          return
        }
      }
      addRequestItem({
        productId: request.id,
        requestId: request.id,
        name: `ฝากหา: ${request.title}`,
        price: request.quote,
        imageUrl: request.photoUrls[0] ?? '',
        qty: request.qty,
        variant: request.options || undefined,
        category: request.country,
      })
      navigate('/checkout')
    } catch (e) {
      setError(errorMessage(e, 'ยืนยันไม่สำเร็จ ลองกดอีกครั้ง'))
    } finally {
      acceptingRef.current = false
      setAccepting(false)
    }
  }

  return (
    <div className="flex flex-1 flex-col">
      <TopAppBar title="คำขอฝากหา" onBack={() => navigate('/request')} />
      <div className="flex flex-1 flex-col gap-4 px-4 pb-6 pt-2">
        {justSent && (
          <Card variant="tonal" className="space-y-3 p-4 text-sm">
            <div className="flex items-center gap-2 font-semibold">
              <Icon name="checkCircle" size={22} weight="fill" />
              ส่งคำขอแล้ว
            </div>
            <p className="leading-relaxed opacity-90">
              {sentSet.length > 1
                ? `ส่ง ${sentSet.length} ชิ้นแล้ว แต่ละชิ้นมีรหัสของตัวเอง ร้านแจ้งราคาแยกทีละชิ้นทาง LINE OA`
                : 'เก็บรหัสนี้ไว้ ร้านจะแจ้งราคาทาง LINE OA และอัปเดตที่หน้านี้'}
            </p>
            {sentSet.length > 1 && (
              <div className="flex flex-wrap gap-2">
                {sentSet.map((id, n) => (
                  <Link
                    key={id}
                    to={`/request/${id}?new=1&set=${sentSet.join(',')}`}
                    replace
                    className={`rounded-full border px-3 py-1 font-mono text-xs ${id === requestId ? 'border-on-primary-container bg-on-primary-container/10 font-semibold' : 'border-on-primary-container/40'}`}
                  >
                    {n + 1}. {id}
                  </Link>
                ))}
              </div>
            )}
            <div className="border border-dashed border-on-primary-container/40 px-4 py-3 text-center">
              <p className="text-xs opacity-80">รหัสคำขอ</p>
              <p className="mt-1 font-mono text-2xl font-semibold tracking-wider">{requestId}</p>
            </div>
            <div className="flex gap-2">
              <Button variant="outlined" className="h-10 flex-1 px-3" icon="link" onClick={copyLink}>
                {copied ? 'คัดลอกแล้ว' : 'คัดลอกลิงก์ติดตาม'}
              </Button>
            </div>
            {lineOaUrl && (
              <a href={lineOaUrl} target="_blank" rel="noreferrer" className="block">
                <Button full icon="chat">
                  แอด LINE OA เพื่อรับแจ้งราคา
                </Button>
              </a>
            )}
          </Card>
        )}

        {request === undefined && !loadError && <p className="text-sm text-on-surface-variant">กำลังโหลด...</p>}
        {loadError && (
          <div className="space-y-2">
            <p role="alert" className="text-sm text-error">
              {loadError}
            </p>
            <Button variant="outlined" className="h-9" onClick={() => setReload((n) => n + 1)}>
              ลองใหม่
            </Button>
          </div>
        )}
        {request === null && !loadError && (
          <p className="text-sm text-on-surface-variant">
            ไม่พบคำขอ {requestId} ลองตรวจรหัสอีกครั้ง (รหัสขึ้นต้นด้วย REQ-) หรือ <Link to="/request" className="text-primary underline">ส่งคำขอใหม่</Link>
          </p>
        )}

        {request && status && (
          <>
            <Card className="space-y-3 p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-sm font-semibold tracking-wider text-on-surface">{request.id}</span>
                <span className={`inline-flex h-8 items-center rounded-full px-3 text-sm font-medium ${REQUEST_STATUS[status].cls}`}>
                  {REQUEST_STATUS[status].text}
                </span>
              </div>
              <p className="text-sm leading-relaxed text-on-surface-variant">{REQUEST_STATUS[status].detail}</p>

              {canOrder && request.quote != null && (
                <div className="space-y-1 border-t border-outline-variant pt-3">
                  <div className="flex items-baseline justify-between">
                    <span className="text-sm text-on-surface-variant">ราคาต่อชิ้น (รวมค่าส่งถึงไทย)</span>
                    <span className="num text-base font-semibold text-on-surface">{baht(request.quote)}</span>
                  </div>
                  <div className="flex items-baseline justify-between">
                    <span className="text-sm text-on-surface-variant">ยอดรวม {request.qty} ชิ้น</span>
                    <span className="num text-2xl font-bold text-primary">{baht(request.quote * request.qty)}</span>
                  </div>
                  {status === 'quoted' && request.quoteExpiresAt && (
                    <p className="flex items-center gap-1 pt-1 text-xs text-on-surface-variant">
                      <Icon name="schedule" size={14} />
                      ราคานี้ใช้ได้ถึง {formatThaiDateTime(request.quoteExpiresAt)}
                    </p>
                  )}
                </div>
              )}
            </Card>

            <Card className="space-y-3 p-3">
              {request.photoUrls.length > 0 && (
                <div className="flex gap-2 overflow-x-auto">
                  {request.photoUrls.map((url, i) => (
                    <ProductImage
                      key={url}
                      src={url}
                      alt={`${request.title} รูปที่ ${i + 1}`}
                      className="h-28 w-24 flex-none rounded-md border border-outline-variant"
                    />
                  ))}
                </div>
              )}
              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
                <dt className="text-on-surface-variant">สินค้า</dt>
                <dd className="text-on-surface">{request.title}</dd>
                <dt className="text-on-surface-variant">ประเทศ</dt>
                <dd className="text-on-surface">{COUNTRY_TH[request.country]}</dd>
                <dt className="text-on-surface-variant">จำนวน</dt>
                <dd className="text-on-surface">{request.qty} ชิ้น</dd>
                {request.options && (
                  <>
                    <dt className="text-on-surface-variant">ตัวเลือก</dt>
                    <dd className="text-on-surface">{request.options}</dd>
                  </>
                )}
                {request.link && (
                  <>
                    <dt className="text-on-surface-variant">ลิงก์</dt>
                    <dd className="min-w-0 truncate">
                      <a href={request.link} target="_blank" rel="noreferrer" className="text-primary underline">
                        {request.link}
                      </a>
                    </dd>
                  </>
                )}
              </dl>
            </Card>

            {error && (
              <p role="alert" className="text-sm text-error">
                {error}
              </p>
            )}

            {canOrder && (
              <Button full disabled={accepting} className="mt-auto" onClick={confirmOrder}>
                {accepting ? 'กำลังยืนยัน...' : status === 'accepted' ? 'ไปชำระเงิน' : `ยืนยันสั่ง ${baht((request.quote ?? 0) * request.qty)}`}
              </Button>
            )}
            {status === 'expired' && lineOaUrl && (
              <a href={lineOaUrl} target="_blank" rel="noreferrer" className="mt-auto block">
                <Button full variant="outlined" icon="chat">
                  ทัก LINE OA ขอราคาใหม่
                </Button>
              </a>
            )}
          </>
        )}
      </div>
    </div>
  )
}
