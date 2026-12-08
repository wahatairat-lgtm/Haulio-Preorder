export type Category = 'kr' | 'jp'

export interface Product {
  id: string
  name: string
  category: Category
  brand?: string
  type?: string
  price: number
  imageUrl: string
  description?: string
  deadline?: string
  variants?: string[]
  available: boolean
}

export interface CartItem {
  productId: string
  name: string
  price: number
  imageUrl: string
  qty: number
  variant?: string
  /** มีค่า = ของฝากหา (ราคาจากใบเสนอราคา จำนวนตามคำขอ แก้จำนวนในตะกร้าไม่ได้) */
  requestId?: string
  /** ประเทศ (ตะกร้าเก่าที่ไม่มีช่องนี้ หาจากรายการสินค้าแทน) */
  category?: Category
  /** ราคาเดิมตอนใส่ตะกร้า — มีค่าเมื่อร้านเปลี่ยนราคาหลังจากนั้น (แสดงให้ลูกค้าเห็น) */
  priceWas?: number
}

export type OrderStatus = 'pending' | 'paid' | 'rejected' | 'shipped' | 'done'

export interface Order {
  id: string
  items: CartItem[]
  total: number
  customerName: string
  customerPhone: string
  lineId?: string
  address: string
  note?: string
  slipUrl: string
  status: OrderStatus
  createdAt: string
  /** เลขพัสดุ (แอดมินกรอกในแท็บ Orders) */
  trackingNo?: string
}

export interface BankInfo {
  bankName: string
  accountName: string
  accountNumber: string
  promptpay?: string
}

export interface CategorySchedule {
  openRange: string
  shipDate: string
}

export type Schedule = Record<Category, CategorySchedule>

export type RequestStatus = 'new' | 'quoted' | 'accepted' | 'ordered' | 'unavailable' | 'expired'

/** คำขอฝากหา (แท็บ Requests) — เฉพาะข้อมูลที่ลูกค้าเห็นได้ ไม่มีเบอร์/ชื่อ LINE */
export interface CustomerRequest {
  id: string
  createdAt: string
  country: Category
  title: string
  link?: string
  photoUrls: string[]
  qty: number
  options?: string
  note?: string
  /** ราคาขายต่อชิ้น (บาท) — null จนกว่าแอดมินจะแจ้งราคา */
  quote: number | null
  quoteExpiresAt?: string
  status: RequestStatus
}
