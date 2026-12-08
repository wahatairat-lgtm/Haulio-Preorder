import { Link, useNavigate } from 'react-router-dom'
import { useCart } from '../context/CartContext'
import { useCartCheck } from '../hooks/useCartCheck'
import { cartCategories, formatDeadline, isBlocking, ISSUE_TEXT, lineKey } from '../lib/cartCheck'
import { baht } from '../lib/format'
import { Button, Card, Icon, IconButton, ProductImage, QuantityStepper, TopAppBar } from '../ui'

export default function CartPage() {
  const { items, setQty, removeItem, total, count } = useCart()
  const navigate = useNavigate()
  const check = useCartCheck()
  const categories = cartCategories(items, check.products)

  if (items.length === 0) {
    return (
      <div className="flex flex-1 flex-col">
        <TopAppBar title="ตะกร้าของฉัน" />
        <div className="flex flex-1 flex-col items-center justify-center gap-4 px-6 text-center">
          <span className="flex size-16 items-center justify-center border border-dashed border-outline text-on-surface-variant">
            <Icon name="bag" size={30} />
          </span>
          <p className="text-sm text-on-surface-variant">ตะกร้ายังว่างอยู่<br />เลือกสินค้าที่ชอบ แล้วกลับมาชำระเงินที่นี่</p>
          <Link to="/">
            <Button>ไปเลือกสินค้า</Button>
          </Link>
        </div>
      </div>
    )
  }

  return (
    <div className="flex flex-1 flex-col">
      <TopAppBar title="ตะกร้าของฉัน" />

      <main className="flex-1 space-y-3 px-4 pb-4 pt-2">
        {items.map((item) => (
          <Card key={item.productId + (item.variant ?? '')} className="flex gap-3 p-3">
            <ProductImage src={item.imageUrl} alt={item.name} code={item.productId} className="h-24 w-20 flex-none rounded-md border border-outline-variant" />
            <div className="flex min-w-0 flex-1 flex-col justify-between">
              <div className="flex items-start gap-1">
                <div className="min-w-0 flex-1">
                  <p className="line-clamp-2 text-sm font-medium leading-snug text-on-surface">{item.name}</p>
                  {item.variant && <p className="mt-0.5 truncate text-xs text-on-surface-variant">ตัวเลือก: {item.variant}</p>}
                  {(() => {
                    const issue = check.issues.get(lineKey(item))
                    if (issue && isBlocking(issue))
                      return (
                        <p role="alert" className="mt-1 text-xs font-medium text-error">
                          {ISSUE_TEXT[issue.kind]}
                          {issue.kind === 'closed' && issue.deadline ? ` (ปิด ${formatDeadline(issue.deadline)})` : ''}
                        </p>
                      )
                    if (item.priceWas !== undefined && item.priceWas !== item.price)
                      return (
                        <p className="mt-1 text-xs font-medium text-primary">
                          {ISSUE_TEXT[item.requestId ? 'requestPrice' : 'price']} (เดิม {baht(item.priceWas)})
                        </p>
                      )
                    return null
                  })()}
                </div>
                <IconButton
                  size="sm"
                  icon="delete"
                  label={`ลบ ${item.name}`}
                  className="text-error"
                  onClick={() => removeItem(item.productId, item.variant)}
                />
              </div>
              <div className="flex items-center justify-between">
                <span className="num text-base font-semibold text-on-surface">{baht(item.price)}</span>
                {item.requestId ? (
                  <span className="text-sm text-on-surface-variant">ฝากหา x{item.qty}</span>
                ) : (
                  <QuantityStepper value={item.qty} onChange={(n) => setQty(item.productId, n, item.variant)} />
                )}
              </div>
            </div>
          </Card>
        ))}

        <Card variant="filled" className="space-y-2 p-4 text-sm">
          <div className="flex justify-between text-on-surface-variant">
            <span>จำนวนสินค้า</span>
            <span>{count} ชิ้น</span>
          </div>
          <div className="flex items-baseline justify-between border-t border-outline-variant pt-2">
            <span className="font-medium text-on-surface">ยอดรวม</span>
            <span className="num text-xl font-semibold text-on-surface">{baht(total)}</span>
          </div>
          {categories.length > 1 && (
            <p className="border-t border-outline-variant pt-2 text-xs text-on-surface-variant">
              มีทั้งสินค้าเกาหลีและญี่ปุ่น — ร้านสั่งและส่งแยกรอบตามวันส่งของแต่ละประเทศ
              {check.settings?.schedule &&
                categories.map((c) =>
                  check.settings!.schedule[c]?.shipDate ? ` · ${c === 'kr' ? 'เกาหลี' : 'ญี่ปุ่น'} ส่ง ${check.settings!.schedule[c].shipDate}` : '',
                )}
            </p>
          )}
        </Card>
      </main>

      <footer className="sticky bottom-[88px] z-10 bg-surface px-4 pb-3 pt-2">
        {check.blocking && <p className="pb-2 text-center text-xs text-error">ลบรายการที่สั่งไม่ได้ออกก่อนชำระเงิน</p>}
        <Button full disabled={check.blocking} onClick={() => navigate('/checkout')}>
          ไปชำระเงิน
        </Button>
      </footer>
    </div>
  )
}
