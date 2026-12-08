"""python3 -m unittest test_pricing  (รันจากโฟลเดอร์ sheet-templates — `npm test` รันให้)"""
import unittest

from pricing import DEFAULTS, quote, round_up_to_90, setting_number, weight_or_default


class SpecExamples(unittest.TestCase):
    def test_sunscreen_590(self):
        q = quote(14000, 0.1, "kr", "catalog", DEFAULTS)
        self.assertEqual(round(q["total_cost"]), 418)
        self.assertEqual(q["price"], 590)

    def test_skincare_set_1990(self):
        q = quote(45000, 0.8, "kr", "catalog", DEFAULTS)
        self.assertEqual(round(q["total_cost"]), 1502)
        self.assertEqual(q["price"], 1990)

    def test_min_weight_and_request_min_profit(self):
        self.assertEqual(quote(14000, 0, "kr")["shipping"], 40)
        self.assertGreaterEqual(quote(3000, 0.1, "kr", "request")["profit"], 120)

    def test_helpers(self):
        self.assertEqual(round_up_to_90(543.5), 590)
        self.assertEqual(round_up_to_90(590), 590)
        self.assertEqual(setting_number("5%", 0), 0.05)
        self.assertEqual(setting_number("ใส่เรท", 7), 7)
        self.assertEqual(weight_or_default(""), 0.1)
        self.assertEqual(weight_or_default("0.8"), 0.8)


if __name__ == "__main__":
    unittest.main()
