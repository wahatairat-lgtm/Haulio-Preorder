#!/usr/bin/env python3
"""ราคาขายที่อิงราคาตลาดไทย (ญี่ปุ่น)

อ่าน: price-report.csv (จาก catalog_to_products.py), Products.new.csv, market-jp.csv
เขียน: price-final-jp.csv (รายงาน) + Products.jp.csv (พร้อมวางแท็บ Products)

กฎ:
- ไม่มีราคาตลาด → ใช้ราคาตามสูตร (ต้นทุน + markup) flag NO_MARKET
- มีราคาตลาด → ราคาขาย = เลขลงท้าย 90 ที่สูงสุดแต่ไม่เกินราคาตลาด (ไม่แพงกว่าร้านในไทย)
  - กำไร/ราคาขาย < 12%  → DROP  (ไม่คุ้มขาย ในไทยซื้อได้ถูกกว่าต้นทุนเรา)
  - 12–20%              → THIN  (ขายได้ แต่กำไรบาง)
  - >= 20%              → OK

usage: python3 market_price.py
"""
import csv
import math

DROP_BELOW = 0.12
THIN_BELOW = 0.20
KEEP_ABOVE_MARKET = True  # True = ของที่ไม่คุ้ม (DROP) ยังขายต่อ ที่ราคาขั้นต่ำซึ่งกำไร >= DROP_BELOW


def floor_to_90(x):
    """เลขลงท้าย 90 ที่มากที่สุดซึ่ง <= x"""
    return math.floor((x - 90) / 100) * 100 + 90


def main():
    report = {r["id"]: r for r in csv.DictReader(open("price-report.csv", encoding="utf-8")) if r.get("total_cost")}
    market = {r["id"]: r for r in csv.DictReader(open("market-jp.csv", encoding="utf-8"))}
    with open("Products.new.csv", encoding="utf-8") as f:
        products = list(csv.DictReader(f))

    out = []
    for p in products:
        r = report.get(p["id"])
        if not r:
            out.append([p["id"], p["name"], "", "", p["price"], "", "", "", "NO_COST"])
            continue
        cost = float(r["total_cost"])
        formula = int(float(r["new_price"]))
        m = market.get(p["id"])
        if m:
            mp = float(m["market_price"])
            price = floor_to_90(mp)
            margin = (price - cost) / price
            flag = "DROP" if margin < DROP_BELOW else "THIN" if margin < THIN_BELOW else "OK"
            if flag == "DROP" and KEEP_ABOVE_MARKET:
                # เจ้าของร้านเลือกขายต่อ (2026-12-08): ไม่ขาดทุน — ราคาขั้นต่ำที่ได้กำไร DROP_BELOW แม้แพงกว่าตลาด
                price = max(price, math.ceil((cost / (1 - DROP_BELOW) - 90) / 100) * 100 + 90)
                margin = (price - cost) / price
                flag = "ABOVE_MARKET"
        else:
            mp, price = "", formula
            margin = (price - cost) / price
            flag = "NO_MARKET"
        p["price"] = str(price)
        out.append([p["id"], p["name"], round(cost), formula, mp, price, round(price - cost), f"{margin:.0%}", flag])

    with open("price-final-jp.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["id", "name", "total_cost", "formula_price", "market_price", "final_price", "profit", "margin_on_price", "flag"])
        w.writerows(out)
    with open("Products.jp.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=list(products[0].keys()))
        w.writeheader()
        w.writerows(products)

    for flag in ("OK", "THIN", "DROP", "ABOVE_MARKET", "NO_MARKET", "NO_COST"):
        rows = [x for x in out if x[-1] == flag]
        if rows:
            print(f"{flag}: {len(rows)}")
            if flag != "NO_MARKET":
                for x in rows:
                    print(f"   {x[0]:5} {x[1][:40]:40} cost {x[2]}  formula {x[3]}  market {x[4]}  -> {x[5]} ({x[7]})")


if __name__ == "__main__":
    main()
