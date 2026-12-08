import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import StatusBadge from '../components/StatusBadge'
import { errorMessage, fetchOrder } from '../lib/api'
import { isRequestId } from '../lib/requests'
import { baht } from '../lib/format'
import type { Order, OrderStatus } from '../types'
import { Button, Card, cx, ProductImage, SearchBar, TopAppBar } from '../ui'

const STEPS: { status: OrderStatus; label: string }[] = [
  { status: 'pending', label: 'รับออเดอร์' },
  { status: 'paid', label: 'ชำระเงินแล้ว' },
  { status: 'shipped', label: 'จัดส่งแล้ว' },
  { status: 'done', label: 'เสร็จสิ้น' },
]

export default function TrackOrderPage() {
  const [searchParams] = useSearchParams()
  const [orderId, setOrderId] = useState(searchParams.get('order') ?? '')
  const [order, setOrder] = useState<Order | null | undefined>(undefined)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)
  const seq = useRef(0)
  const navigate = useNavigate()

  async function lookup(raw: string) {
    const id = raw.trim().toUpperCase()
    if (!id) return
    // รหัสฝากหา (REQ-xxxx) มีหน้าสถานะของตัวเอง
    if (isRequestId(id)) {
      navigate(`/request/${id}`)
      return
    }
    const mine = ++seq.current // กดค้นหลายครั้ง แสดงผลของครั้งล่าสุดเท่านั้น
    setOrder(undefined)
    setError('')
    // รหัสออเดอร์ = HL + 8 ตัว — ผิดรูปแบบตอบ "ไม่พบ" เลยไม่ต้องรอเซิร์ฟเวอร์
    if (!/^HL[A-Z0-9]{4,}$/.test(id)) {
      setOrder(null)
      return
    }
    setLoading(true)
    try {
      const o = await fetchOrder(id)
      if (mine === seq.current) setOrder(o)
    } catch (e) {
      if (mine === seq.current) setError(errorMessage(e, 'ตรวจสอบออเดอร์ไม่สำเร็จ ลองอีกครั้ง'))
    } finally {
      if (mine === seq.current) setLoading(false)
    }
  }

  useEffect(() => {
    if (orderId) lookup(orderId)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- ค้นครั้งเดียวตอนเปิดจากลิงก์ ?order=
  }, [])

  async function copyTracking(no: string) {
    try {
      await navigator.clipboard.writeText(no)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // clipboard ใช้ไม่ได้ — ลูกค้าจดเองได้
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault()
    lookup(orderId)
  }

  const stepIndex = order ? STEPS.findIndex((s) => s.status === order.status) : -1

  return (
    <div className="flex flex-1 flex-col">
      <TopAppBar title="เช็คสถานะออเดอร์" />
      <div className="flex flex-1 flex-col gap-4 px-4 pb-6 pt-2">
        <form onSubmit={handleSubmit} className="flex gap-2">
          <div className="min-w-0 flex-1">
            <SearchBar value={orderId} onChange={(e) => setOrderId(e.target.value)} placeholder="เช่น HL1A2B3C4D หรือ REQ-AB12" aria-label="รหัสออเดอร์" />
          </div>
          <Button type="submit" className="px-5" disabled={loading}>
            ตรวจสอบ
          </Button>
        </form>

        {loading && <p className="text-sm text-on-surface-variant">กำลังตรวจสอบ...</p>}
        {error && (
          <p role="alert" className="text-sm text-error">
            {error}
          </p>
        )}

        {order === null && <p className="text-sm text-on-surface-variant">ไม่พบออเดอร์นี้ ลองตรวจรหัสอีกครั้ง (รหัสขึ้นต้นด้วย HL)</p>}

        {order && (
          <>
            <Card className="space-y-3 p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-sm font-semibold tracking-wider text-on-surface">{order.id}</span>
                <StatusBadge status={order.status} />
              </div>
              {order.status === 'rejected' && (
                <p className="text-sm text-on-surface-variant">สลิปที่ส่งมาตรวจสอบไม่ได้ ร้านจะติดต่อทาง LINE ที่ให้ไว้ตอนสั่งซื้อ</p>
              )}
              {order.status !== 'rejected' && stepIndex >= 0 && (
                <ol className="flex items-start pt-1">
                  {STEPS.map((s, i) => (
                    <li key={s.status} className="relative flex flex-1 flex-col items-center gap-1 text-center">
                      {i > 0 && (
                        <span className={cx('absolute right-1/2 top-2 h-0.5 w-full', i <= stepIndex ? 'bg-primary' : 'bg-outline-variant')} />
                      )}
                      <span
                        className={cx(
                          'relative z-10 h-4 w-4 rounded-full border-2',
                          i <= stepIndex ? 'border-primary bg-primary' : 'border-outline-variant bg-surface-container-lowest',
                        )}
                      />
                      <span className={cx('text-[11px] leading-tight', i <= stepIndex ? 'font-medium text-on-surface' : 'text-on-surface-variant')}>
                        {s.label}
                      </span>
                    </li>
                  ))}
                </ol>
              )}
              {order.trackingNo && (
                <div className="flex items-center justify-between gap-2 border-t border-outline-variant pt-3">
                  <div className="min-w-0">
                    <p className="text-xs text-on-surface-variant">เลขพัสดุ</p>
                    <p className="truncate font-mono text-base font-semibold tracking-wider text-on-surface">{order.trackingNo}</p>
                  </div>
                  <Button variant="text" className="h-8 flex-none px-3" onClick={() => copyTracking(order.trackingNo!)}>
                    {copied ? 'คัดลอกแล้ว' : 'คัดลอก'}
                  </Button>
                </div>
              )}
            </Card>

            <Card className="divide-y divide-outline-variant">
              {order.items.map((item) => (
                <div key={item.productId + (item.variant ?? '')} className="flex items-center gap-3 p-3 text-sm">
                  <ProductImage src={item.imageUrl} alt={item.name} code={item.productId} className="h-14 w-12 flex-none rounded-sm border border-outline-variant" />
                  <span className="min-w-0 flex-1">
                    <span className="line-clamp-2 text-on-surface">{item.name}</span>
                    {item.variant && <span className="block truncate text-xs text-on-surface-variant">{item.variant}</span>}
                  </span>
                  <span className="text-on-surface-variant">x{item.qty}</span>
                </div>
              ))}
              <div className="flex items-baseline justify-between p-3">
                <span className="text-sm text-on-surface-variant">ยอดรวม</span>
                <span className="num text-lg font-semibold text-on-surface">{baht(order.total)}</span>
              </div>
            </Card>
          </>
        )}
      </div>
    </div>
  )
}
