#!/usr/bin/env python3
"""แปลง Catelog.csv (export จากแท็บ Catelog) -> Products.new.csv + price-report.csv

ราคาขาย = สูตรใน pricing.py (docs/photo-request-spec.md ข้อ 2): ต้นทุนเยน x เรทร้าน + ค่าส่งตามน้ำหนัก
+ packFee แล้วบวก markupCatalog / minProfitCatalog ปัดขึ้นลงท้าย 90

- เรทที่ใส่ใน command line = เรทจริง (สคริปต์บวก fxBuffer ให้เอง)
- น้ำหนัก: คอลัมน์ "Weight (kg)" หรือ "weight_kg" (ไม่บังคับ) ว่าง = 0.1 kg
- Settings.csv (ไม่บังคับ) = export แท็บ Settings เพื่อใช้ค่า shipPerKg_jp / markup ฯลฯ ชุดเดียวกับแอป
- price-report.csv: flag UNDER = ราคาเดิมต่ำกว่าสูตรใหม่ (ขาดทุน/กำไรไม่ถึงเกณฑ์)

usage: python3 catalog_to_products.py Catelog.csv 0.2137 [Settings.csv]
"""
import csv
import re
import sys

from pricing import load_settings, quote, round_up_to_90, weight_or_default
# สินค้าเดียวกันที่ใน Catelog แยกแถวตามรส -> รวมเป็นสินค้าเดียวที่เลือกรสได้ (รหัสแรกเป็นรหัสหลัก)
MERGES = [
    ("Royce Nama Chocolate", ["S01", "S02", "S03"], ["Matcha", "Au Lait", "Bitter"]),
    ("Royce Potato Chip Chocolate", ["S04", "S05"], ["Original", "Mild Bitter"]),
]
CATEGORY = "jp"  # แอปกรองด้วย kr / jp เท่านั้น แบรนด์เก็บในคอลัมน์ brand


def num(s):
    s = re.sub(r"[^\d.\-]", "", s or "")
    return float(s) if s not in ("", "-", ".") else None


def price_ending_90(cost):
    """(คงไว้ให้สคริปต์เก่า) x90 ที่ต่ำสุด และ >= cost x 1.35 — สูตรใหม่ใช้ pricing.quote"""
    return round_up_to_90(cost * 1.35)


def weight_of(r):
    return weight_or_default(r.get("Weight (kg)") or r.get("weight_kg") or r.get("Weight"))


def main(path, rate, settings_path=None):
    settings = load_settings(settings_path)
    settings["rate_jp"] = rate
    with open(path, newline="", encoding="utf-8-sig") as f:
        rows = list(csv.DictReader(f))

    products, report = [], []
    brand = ""
    for r in rows:
        code = (r.get("Code") or "").strip()
        b = (r.get("Brand") or "").strip()
        if b and not re.search(r"[\u0e00-\u0e7f]", b):  # ข้อความไทยในช่อง Brand = โน้ต ไม่ใช่แบรนด์
            brand = b
        name = (r.get("Product") or "").strip()
        if not name:
            continue
        if not code:
            report.append(["", name, "", "", "", num(r.get("Price")) or "", "", "", "", "NO_CODE"])
            continue

        yen = num(r.get("Cost - Yen"))
        old = num(r.get("Price"))
        if not yen:
            report.append([code, name, "", "", "", old or "", "", "", "", "NO_COST"])
            continue

        w = weight_of(r)
        q = quote(yen, w, "jp", "catalog", settings)
        price = q["price"]
        flag = "UNDER" if old and old < price else "OK"
        report.append([code, name, int(yen), w, q["total_cost"], old or "", price, q["profit"], f"{q['markup']:.1%}", flag])
        img = (r.get("Column 1") or "").strip()
        if not re.match(r"https?://\S+\.(jpg|jpeg|png|webp)$", img, re.I):
            img = ""
        products.append([code, name, CATEGORY, price, img, "", "", "", "TRUE", brand])

    for name, codes, flavors in MERGES:
        rows_ = [x for x in products if x[0] in codes]
        if len(rows_) == len(codes):
            head = rows_[0]
            head[1] = name
            head[7] = ", ".join(flavors)
            products = [x for x in products if x not in rows_[1:]]

    with open("Products.new.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["id", "name", "category", "price", "imageUrl", "description", "deadline", "variants", "available", "brand"])
        w.writerows(products)

    with open("price-report.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["id", "name", "yen", "weight_kg", "total_cost", "old_price", "new_price", "profit", "markup", "flag"])
        w.writerows(report)

    under = sum(1 for x in report if x[-1] == "UNDER")
    nocost = sum(1 for x in report if x[-1] == "NO_COST")
    print(f"products: {len(products)}  old price below new formula: {under}  no cost (skipped): {nocost}")


if __name__ == "__main__":
    if len(sys.argv) not in (3, 4):
        sys.exit(__doc__)
    main(sys.argv[1], float(sys.argv[2]), sys.argv[3] if len(sys.argv) == 4 else None)
