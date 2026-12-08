"""สูตรราคาขาย (docs/photo-request-spec.md ข้อ 2) — สำเนาของ src/lib/pricing.ts / apps-script/Code.gs

    เรทร้าน     = เรทจริง x (1 + fxBuffer)
    ต้นทุนสินค้า = ราคาต้นทาง x เรทร้าน
    ค่าขนส่ง     = max(น้ำหนัก, 0.1 kg) x shipPerKg[ประเทศ]
    ต้นทุนรวม   = ต้นทุนสินค้า + ค่าขนส่ง + packFee
    ราคาขาย     = ปัดขึ้นให้ลงท้าย 90 ของ max(ต้นทุนรวม x (1 + markup), ต้นทุนรวม + minProfit)

แก้สูตรที่นี่ต้องแก้อีกสองไฟล์ให้ตรงกัน (test_pricing.py + src/lib/pricing.test.ts เช็คตัวอย่างเดียวกัน)
"""
import csv
import math
import re

MIN_WEIGHT_KG = 0.1
DEFAULT_WEIGHT_KG = 0.1  # แถวที่ไม่มีน้ำหนักในแคตตาล็อก

DEFAULTS = {
    "fxBuffer": 0.05,
    "rate_kr": 0.0247,
    "rate_jp": 0.2137,
    "shipPerKg_kr": 400,
    "shipPerKg_jp": 450,
    "packFee": 15,
    "markupCatalog": 0.30,
    "markupRequest": 0.35,
    "minProfitCatalog": 80,
    "minProfitRequest": 120,
    "quoteValidHours": 48,
}

POSITIVE_KEYS = {"rate_kr", "rate_jp", "shipPerKg_kr", "shipPerKg_jp", "quoteValidHours"}


def setting_number(value, fallback):
    """0.05 / "0.05" / "5%" / "฿1,200" -> ตัวเลข; อ่านไม่ได้ใช้ fallback"""
    if isinstance(value, (int, float)):
        return float(value)
    s = (value or "").strip()
    if not re.search(r"\d", s):
        return fallback
    try:
        n = float(re.sub(r"[^\d.\-]", "", s))
    except ValueError:
        return fallback
    return n / 100 if s.endswith("%") else n


def load_settings(path=None):
    """อ่าน Settings.csv (export จากแท็บ Settings, คอลัมน์ key,value) ทับค่าเริ่มต้น"""
    s = dict(DEFAULTS)
    if path:
        with open(path, newline="", encoding="utf-8-sig") as f:
            for row in csv.DictReader(f):
                k = (row.get("key") or "").strip()
                if k in s:
                    v = setting_number(row.get("value"), s[k])
                    # เรท/ค่าส่ง/อายุราคา ≤ 0 หรือค่าติดลบ = กรอกผิด ใช้ค่าเริ่มต้น (ตรงกับ pricing.ts)
                    if v < 0 or (v == 0 and k in POSITIVE_KEYS):
                        continue
                    s[k] = v
    return s


def weight_or_default(value):
    w = setting_number(value, DEFAULT_WEIGHT_KG) if value not in (None, "") else DEFAULT_WEIGHT_KG
    return w if w > 0 else DEFAULT_WEIGHT_KG


def round_up_to_90(x):
    """จำนวนที่ลงท้าย 90 ที่น้อยที่สุดซึ่ง >= x"""
    return max(90, math.ceil((x - 90) / 100) * 100 + 90)


def quote(origin_price, weight_kg, country, kind="catalog", settings=None):
    """คืน dict: total_cost, price, profit, markup (กำไร/ต้นทุนรวม) — country 'kr'|'jp', kind 'catalog'|'request'"""
    s = settings or DEFAULTS
    c = "jp" if str(country).strip().lower() == "jp" else "kr"
    shop_rate = s[f"rate_{c}"] * (1 + s["fxBuffer"])
    goods = origin_price * shop_rate
    shipping = max(MIN_WEIGHT_KG, weight_kg or 0) * s[f"shipPerKg_{c}"]
    total = goods + shipping + s["packFee"]
    key = "Request" if kind == "request" else "Catalog"
    price = round_up_to_90(max(total * (1 + s[f"markup{key}"]), total + s[f"minProfit{key}"]))
    return {
        "goods_cost": round(goods, 2),
        "shipping": round(shipping, 2),
        "total_cost": round(total, 2),
        "price": price,
        "profit": round(price - total, 2),
        "markup": (price - total) / total if total else 0,
    }
