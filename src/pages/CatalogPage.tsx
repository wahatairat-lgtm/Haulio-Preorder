import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import logo from '../assets/logo.jpg'
import ProductCard from '../components/ProductCard'
import ProductSheet from '../components/ProductSheet'
import WindowLabel from '../components/WindowLabel'
import { useCart } from '../context/CartContext'
import { cachedProducts, cachedSettings, fetchProducts, fetchSettings } from '../lib/api'
import { productType, typesIn } from '../lib/categorize'
import { hasProductImage } from '../lib/image'
import { CATEGORY_LABEL, openCategories } from '../lib/rounds'
import { searchProducts } from '../lib/search'
import type { Category, Product, Schedule } from '../types'
import { Button, Chip, SearchBar, Snackbar, StampTabs } from '../ui'


export default function CatalogPage() {
  const [products, setProducts] = useState<Product[]>(() => cachedProducts() ?? [])
  const [loading, setLoading] = useState(() => !cachedProducts())
  const [failed, setFailed] = useState(false)
  const [searchParams] = useSearchParams()
  const [schedule, setSchedule] = useState<Schedule | null>(() => cachedSettings()?.schedule ?? null)
  const openCats = useMemo(() => openCategories(schedule), [schedule])
  const asked = searchParams.get('tab')
  const [pickedTab, setTab] = useState<Category | null>(asked === 'jp' || asked === 'kr' ? asked : null)
  // แท็บของประเทศที่ปิดรอบแล้วไม่แสดง → เปิดแท็บแรกที่เปิดรับแทน
  const tab: Category = pickedTab && openCats.includes(pickedTab) ? pickedTab : openCats[0]
  const [type, setType] = useState('')
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<Product | null>(null)
  const [toast, setToast] = useState('')
  const { addItem } = useCart()
  const navigate = useNavigate()

  useEffect(() => {
    fetchProducts()
      .then(setProducts)
      .catch(() => setFailed(!cachedProducts()))
      .finally(() => setLoading(false))
    fetchSettings()
      .then((s) => setSchedule(s.schedule))
      .catch(() => {})
  }, [])

  // การ์ดที่ไม่มีรูป (ไม่มี imageUrl/ไฟล์รูป หรือโหลดรูปไม่ขึ้น) ไม่แสดง
  const [brokenImages, setBrokenImages] = useState<ReadonlySet<string>>(() => new Set())
  const markBroken = (id: string) => setBrokenImages((prev) => (prev.has(id) ? prev : new Set(prev).add(id)))
  const shown = useMemo(() => products.filter((p) => hasProductImage(p) && !brokenImages.has(p.id)), [products, brokenImages])
  const inTab = useMemo(() => shown.filter((p) => p.category === tab), [shown, tab])
  const otherTab: Category | null = openCats.find((c) => c !== tab) ?? null
  const otherHits = useMemo(
    () => (otherTab && query.trim() ? searchProducts(shown.filter((p) => p.category === otherTab), query).length : 0),
    [shown, otherTab, query],
  )
  const types = useMemo(() => typesIn(inTab), [inTab])
  // พิมพ์ค้นหา = ค้นทั้งแท็บ (ไม่ติดตัวกรองหมวด) / ไม่ค้น = กรองตาม chip
  const visible = useMemo(
    () => (query.trim() ? searchProducts(inTab, query) : inTab.filter((p) => !type || productType(p) === type)),
    [inTab, type, query],
  )

  function changeTab(next: Category) {
    setTab(next)
    setType('')
  }

  function add(product: Product, variant: string | undefined, qty: number) {
    for (let i = 0; i < qty; i++) addItem(product, variant)
    setSelected(null)
    setToast(`ใส่ตะกร้าแล้ว: ${product.name}`)
  }

  const range = schedule?.[tab]
  const counts = useMemo(() => ({ kr: shown.filter((p) => p.category === 'kr').length, jp: shown.filter((p) => p.category === 'jp').length }), [shown])

  return (
    <div className="flex flex-1 flex-col">
      <header className="rounded-b-[28px] bg-primary-container px-4 pb-14 pt-5">
        <img src={logo} alt="Haulio Pre-order" className="logo-ink h-9 w-auto" />
        <div className="mt-4">
          <SearchBar value={query} onChange={(e) => setQuery(e.target.value)} placeholder="ค้นหา เช่น กันแดด, matcha, Elixir" aria-label="ค้นหาสินค้า" />
        </div>
      </header>

      {range && (
        <div className="relative z-10 -mt-10 px-4">
          <WindowLabel country={CATEGORY_LABEL[tab]} openRange={range.openRange} shipDate={range.shipDate} />
        </div>
      )}

      {openCats.length > 1 && (
        <div className="px-4 pt-5">
          <StampTabs
            options={openCats.map((c) => ({ value: c, label: CATEGORY_LABEL[c], count: counts[c] }))}
            value={tab}
            onChange={changeTab}
          />
        </div>
      )}

      {types.length > 1 && !query.trim() && (
        <div className="no-scrollbar flex gap-2 overflow-x-auto px-4 pt-4">
          <Chip selected={!type} onClick={() => setType('')}>
            ทั้งหมด
          </Chip>
          {types.map((t) => (
            <Chip key={t} selected={type === t} onClick={() => setType(t)}>
              {t}
            </Chip>
          ))}
        </div>
      )}

      <div className="flex items-baseline justify-between px-4 pb-3 pt-5">
        <h2 className="text-lg font-semibold text-on-surface">{query.trim() ? `ผลการค้นหา` : type || 'สินค้าทั้งหมด'}</h2>
        {!loading && <span className="num text-sm text-on-surface-variant">{visible.length} รายการ</span>}
      </div>

      <main className="flex-1 px-4 pb-6">
        {loading && (
          <div className="grid grid-cols-2 gap-x-3 gap-y-6">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="space-y-2">
                <div className="aspect-4/5 animate-pulse rounded-xl bg-surface-container-high" />
                <div className="h-3 w-3/4 animate-pulse rounded-full bg-surface-container-high" />
                <div className="h-4 w-1/3 animate-pulse rounded-full bg-surface-container-high" />
              </div>
            ))}
          </div>
        )}
        {failed && (
          <div className="flex flex-col items-center gap-3 pt-8 text-center text-sm">
            <p className="text-error">โหลดสินค้าไม่สำเร็จ อินเทอร์เน็ตอาจสะดุด</p>
            <Button variant="outlined" className="h-10" onClick={() => window.location.reload()}>
              ลองอีกครั้ง
            </Button>
          </div>
        )}
        {!loading && !failed && visible.length === 0 && (
          <div className="flex flex-col items-center gap-3 pt-8 text-center text-sm text-on-surface-variant">
            <p>{inTab.length === 0 ? 'ยังไม่มีสินค้าในแท็บนี้' : `ไม่พบ “${query.trim()}” ลองคำอื่น เช่น ชื่อแบรนด์หรือประเภทสินค้า`}</p>
            {otherHits > 0 && (
              <Button variant="outlined" className="h-10" onClick={() => otherTab && changeTab(otherTab)}>
                พบ {otherHits} รายการในแท็บ{otherTab ? CATEGORY_LABEL[otherTab] : ''}
              </Button>
            )}
          </div>
        )}
        <div className="grid grid-cols-2 gap-x-3 gap-y-6">
          {visible.map((p, i) => (
            <ProductCard key={p.id} product={p} onOpen={setSelected} index={i} onImageError={markBroken} />
          ))}
        </div>
      </main>

      <ProductSheet product={selected} onClose={() => setSelected(null)} onAdd={add} />
      {toast && (
        <Snackbar message={toast} actionLabel="ดูตะกร้า" onAction={() => navigate('/cart')} onClose={() => setToast('')} />
      )}
    </div>
  )
}
