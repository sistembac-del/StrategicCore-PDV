import json
import unittest

import build_fiscal_catalogs as catalogs


class OfficialCatalogTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.data, cls.audit = catalogs.build()

    def test_ncm_complete_codes_and_leading_zero(self):
        entries = self.data["ncm"]["entries"]
        self.assertEqual(len(entries), 10515)
        self.assertTrue(all(len(r["code"]) == 8 for r in entries))
        self.assertTrue(any(r["code"].startswith("0") for r in entries))

    def test_ncm_has_hierarchy_and_safe_text(self):
        shirt = next(r for r in self.data["ncm"]["entries"] if r["code"] == "61091000")
        self.assertIn("algod", shirt["context"])
        self.assertIn("camisetas", shirt["context"].lower())
        self.assertGreater(len(shirt["context"]), len(shirt["description"]))
        self.assertEqual(catalogs.clean('<i>Nome</i><script>alert(1)</script>'), "Nome")
        self.assertNotIn("<i>", json.dumps(self.data["ncm"]))

    def test_snapshot_dates_and_source_tracking(self):
        for cat in self.data.values():
            self.assertEqual(cat["snapshotDate"], catalogs.VERSION)
            self.assertEqual(len(cat["source"]["sha256"]), 64)
            self.assertFalse(cat["taxAssignmentValidated"])
        for row in self.data["ncm"]["entries"]:
            self.assertLessEqual(row["validFrom"], catalogs.VERSION)
            self.assertGreaterEqual(row["validTo"], catalogs.VERSION)

    def test_cst_current_only_and_fuel_codes(self):
        codes = {r["code"] for r in self.data["situacoes"]["cst"]}
        self.assertEqual(len(codes), 15)
        self.assertFalse(codes & {"01", "12", "13", "52", "72", "74"})
        self.assertTrue({"02", "15", "53", "61"} <= codes)

    def test_csosn_origin_and_crt(self):
        self.assertEqual(len(self.data["situacoes"]["csosn"]), 10)
        self.assertEqual({r["code"] for r in self.data["situacoes"]["origem"]}, set("012345678"))
        self.assertEqual({r["code"] for r in self.data["situacoes"]["crt"]}, set("1234"))

    def test_cfop_groups_and_inline_description(self):
        entries = {r["code"]: r for r in self.data["cfop"]["entries"]}
        self.assertEqual(len(entries), 651)
        self.assertNotIn("1000", entries)
        self.assertIn("1131", entries)
        self.assertNotIn("Classificam-se", entries["1255"]["description"])
        self.assertIn("Classificam-se", entries["1255"]["context"])
        self.assertEqual(self.data["cfop"]["status"], "technical_table_pending")

    def test_cest_not_certified_and_ambiguous_rows_quarantined(self):
        catalog = self.data["cest"]
        self.assertEqual(catalog["status"], "consolidation_pending")
        codes = {r["code"] for r in catalog["entries"]}
        self.assertFalse({"1700201", "1700203", "1701100", "1702400"} & codes)
        self.assertTrue(any(r["reason"] == "ambiguous_source" for r in self.audit["excludedCest"]))
        self.assertFalse(any("REVOGADO" in r["description"] for r in catalog["entries"]))
        milk = next(r for r in catalog["entries"] if r["code"] == "1701600")
        self.assertEqual(milk["ncmPrefixes"], ["04011010", "04012010"])

    def test_future_cest_never_mixed_with_current_reference(self):
        future = self.audit["futureCest"]
        self.assertEqual(len(future), 5)
        self.assertTrue(all(r["validFrom"] == "2026-11-01" and r["excludedUfs"] == ["SP"] for r in future))
        self.assertFalse({"2104601", "2104701", "2105101"} & {r["code"] for r in self.data["cest"]["entries"]})

    def test_cest_chapter_references_keep_the_segment(self):
        clothes = next(r for r in self.data["cest"]["entries"] if r["code"] == "2805900")
        self.assertEqual(clothes["ncmPrefixes"], ["61", "62", "64"])
        self.assertIn("porta a porta", clothes["segment"].lower())
        self.assertEqual(catalogs.ncm_prefixes("Capítulos 42, 52, 55, 58, 63 e 65"), ["42", "52", "55", "58", "63", "65"])
        self.assertEqual(catalogs.ncm_prefixes("0401.10.10 0401.20.10"), ["04011010", "04012010"])

    def test_published_files_match_reproducible_build(self):
        for name, catalog in self.data.items():
            self.assertEqual(json.loads((catalogs.TARGET / f"{name}.json").read_text(encoding="utf-8")), catalog)


if __name__ == "__main__":
    unittest.main()
