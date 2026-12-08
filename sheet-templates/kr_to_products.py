#!/usr/bin/env python3
"""kr-catalog.csv (ราคาวอน) -> Products.kr.csv + Products.all.csv (JP + KR) + price-report-kr.csv

ราคาขาย = สูตรใน pricing.py (เหมือนของญี่ปุ่น): KRW x เรทร้าน + ค่าส่งตามน้ำหนัก + packFee แล้ว markup ลงท้าย 90
- เรทที่ใส่ = เรทจริง (บวก fxBuffer ให้เอง)
- คอลัมน์ weight_kg ใน kr-catalog.csv ไม่บังคับ ว่าง = 0.1 kg
- price_override (ถ้ามี) ชนะสูตร; ถ้ากำไรต่ำกว่า minProfitCatalog จะติดธง LOW
usage: python3 kr_to_products.py 0.0243 [Settings.csv]
"""
import csv
import sys

from pricing import load_settings, quote, weight_or_default

HEAD = ["id", "name", "category", "price", "imageUrl", "description", "deadline", "variants", "available", "brand"]


def main(rate, settings_path=None):
    settings = load_settings(settings_path)
    settings["rate_kr"] = rate
    out, report = [], []
    for r in csv.DictReader(open("kr-catalog.csv", encoding="utf-8")):
        krw = float(r["krw"])
        w = weight_or_default(r.get("weight_kg"))
        q = quote(krw, w, "kr", "catalog", settings)
        cost = q["total_cost"]
        # ราคาที่เจ้าของกำหนดเอง (price_override) ชนะสูตร
        price = int(r["price_override"]) if r.get("price_override") else q["price"]
        profit = round(price - cost, 2)
        markup = profit / cost
        name = " ".join(x for x in (r["brand"], r["product"], r["size"]) if x)
        out.append([r["code"], name, "kr", price, "", r.get("description", ""), "", ", ".join(v.strip() for v in r.get("variants", "").split("|") if v.strip()), "TRUE", r["brand"]])
        flag = "LOW" if profit < settings["minProfitCatalog"] else ("OVERRIDE" if r.get("price_override") else "OK")
        report.append([r["code"], name, int(krw), w, cost, price, profit, f"{markup:.1%}", flag])

    w = csv.writer(open("Products.kr.csv", "w", newline="", encoding="utf-8"))
    w.writerow(HEAD)
    w.writerows(out)

    jp = list(csv.reader(open("Products.new.csv", encoding="utf-8")))[1:]
    w = csv.writer(open("Products.all.csv", "w", newline="", encoding="utf-8"))
    w.writerow(HEAD)
    w.writerows(jp)
    w.writerows(out)

    w = csv.writer(open("price-report-kr.csv", "w", newline="", encoding="utf-8"))
    w.writerow(["id", "name", "krw", "weight_kg", "total_cost", "new_price", "profit", "markup", "flag"])
    w.writerows(report)
    print(f"KR {len(out)} + JP {len(jp)} = {len(out) + len(jp)} products")
    for x in report:
        print(*x, sep=" | ")


if __name__ == "__main__":
    if len(sys.argv) not in (2, 3):
        sys.exit(__doc__)
    main(float(sys.argv[1]), sys.argv[2] if len(sys.argv) == 3 else None)
