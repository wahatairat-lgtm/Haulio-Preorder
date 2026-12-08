import { useEffect, useMemo, useState } from 'react'
import { cachedSettings, fetchSettings } from '../lib/api'
import { baht } from '../lib/format'
import { pricingFromSettings, quoteLineMessage, quotePrice, type Country, type PriceKind } from '../lib/pricing'
import { Button, Card, SegmentedButton, TextField, TopAppBar } from '../ui'

const CURRENCY: Record<Country, string> = { kr: '₩', jp: '¥' }
const pct = (x: number) => `${(x * 100).toFixed(1)}%`
const num = (s: string) => Number(s.replace(/[^\d.]/g, '')) || 0

/** เครื่องคิดราคาสำหรับแอดมิน — ไม่มีข้อมูลลับ ใช้ค่าจากแท็บ Settings ชุดเดียวกับ Apps Script */
export default function CalcPage() {
  const [rawSettings, setRawSettings] = useState(() => cachedSettings()?.pricing)
  const [country, setCountry] = useState<Country>('kr')
  const [kind, setKind] = useState<PriceKind>('request')
  const [origin, setOrigin] = useState('')
  const [weight, setWeight] = useState('')
  const [rateOverride, setRateOverride] = useState<Partial<Record<Country, string>>>({})
  const [title, setTitle] = useState('')
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    fetchSettings()
      .then((s) => setRawSettings(s.pricing))
      .catch(() => {})
  }, [])

  const settings = useMemo(() => {
    const s = pricingFromSettings(rawSettings)
    const r = rateOverride[country]
    return r && num(r) > 0 ? { ...s, rate: { ...s.rate, [country]: num(r) } } : s
  }, [rawSettings, rateOverride, country])

  const originPrice = num(origin)
  const q = originPrice > 0 ? quotePrice({ originPrice, weightKg: num(weight), country, kind }, settings) : null

  async function copyMessage() {
    if (!q) return
    try {
      await navigator.clipboard.writeText(quoteLineMessage({ title: title.trim() || 'สินค้าที่ฝากหา', country, qty: 1, price: q.price }))
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // clipboard ใช้ไม่ได้
    }
  }

  const rows: [string, string][] = q
    ? [
        [`ต้นทุนสินค้า (เรทร้าน ${q.shopRate.toFixed(4)})`, baht(Math.round(q.goodsCost))],
        [`ค่าส่ง ${q.weightKg} kg × ${settings.shipPerKg[country]}`, baht(Math.round(q.shipping))],
        ['ค่าแพ็ก', baht(q.packFee)],
        ['ต้นทุนรวม', baht(Math.round(q.totalCost))],
      ]
    : []

  return (
    <div className="flex flex-1 flex-col">
      <TopAppBar title="คิดราคา" />
      <div className="flex flex-1 flex-col gap-4 px-4 pb-6 pt-2">
        <SegmentedButton
          options={[
            { value: 'kr', label: 'เกาหลี' },
            { value: 'jp', label: 'ญี่ปุ่น' },
          ]}
          value={country}
          onChange={setCountry}
        />
        <SegmentedButton
          options={[
            { value: 'request', label: 'ฝากหา' },
            { value: 'catalog', label: 'แคตตาล็อก' },
          ]}
          value={kind}
          onChange={setKind}
        />

        <div className="grid grid-cols-2 gap-3">
          <TextField
            label={`ราคาต้นทาง (${CURRENCY[country]})`}
            inputMode="decimal"
            value={origin}
            onChange={(e) => setOrigin(e.target.value)}
          />
          <TextField label="น้ำหนัก (kg)" inputMode="decimal" supporting="ว่าง = 0.1 kg" value={weight} onChange={(e) => setWeight(e.target.value)} />
        </div>
        <TextField
          label={`เรทจริง ${CURRENCY[country]}→฿`}
          inputMode="decimal"
          supporting={`ตาม Settings: ${pricingFromSettings(rawSettings).rate[country]} · บวกเผื่อเรท ${pct(settings.fxBuffer)} ให้อัตโนมัติ`}
          value={rateOverride[country] ?? ''}
          onChange={(e) => setRateOverride((prev) => ({ ...prev, [country]: e.target.value }))}
        />

        {q ? (
          <Card className="space-y-2 p-4 text-sm">
            {rows.map(([label, value], i) => (
              <div key={label} className={`flex justify-between gap-3 ${i === rows.length - 1 ? 'border-t border-outline-variant pt-2 font-medium text-on-surface' : 'text-on-surface-variant'}`}>
                <span>{label}</span>
                <span className="num">{value}</span>
              </div>
            ))}
            <div className="flex items-baseline justify-between border-t border-outline-variant pt-3">
              <span className="font-medium text-on-surface">ราคาขาย</span>
              <span className="num text-3xl font-bold text-primary">{baht(q.price)}</span>
            </div>
            <div className="flex justify-between text-on-surface">
              <span>กำไร</span>
              <span className="num font-semibold">
                {baht(Math.round(q.profit))} · {pct(q.markupPct)} ของต้นทุน · {pct(q.marginPct)} ของราคาขาย
              </span>
            </div>
            <p className="pt-1 text-xs text-on-surface-variant">
              markup {pct(settings.markup[kind])} หรือกำไรขั้นต่ำ {baht(settings.minProfit[kind])} (เอาที่มากกว่า) แล้วปัดขึ้นลงท้าย 90
            </p>
          </Card>
        ) : (
          <p className="text-sm text-on-surface-variant">ใส่ราคาต้นทางเพื่อดูราคาขายและกำไร</p>
        )}

        {q && (
          <div className="space-y-2">
            <TextField label="ชื่อสินค้า (สำหรับข้อความ LINE)" value={title} onChange={(e) => setTitle(e.target.value)} />
            <Button variant="tonal" full icon="chat" onClick={copyMessage}>
              {copied ? 'คัดลอกแล้ว' : 'คัดลอกข้อความแจ้งราคา'}
            </Button>
          </div>
        )}
      </div>
    </div>
  )
}
