import json
import unittest
from pathlib import Path

from convert_fiscal_pdfs import (
    cest_cells_to_record, parse_cfop_pages, parse_cst_lines, verify_cest_page,
)


OUTPUT = Path(__file__).resolve().parents[1] / "output" / "fiscal"


class FiscalPdfConversionTests(unittest.TestCase):
    def test_cst_keeps_leading_zero_and_wrapped_description(self):
        parsed = parse_cst_lines([
            "TABELA CST / CSOSN", "Origem", "\u2022 0 - Nacional",
            "Codigo (CST) - Nota original", "\u2022 00 - Tributada",
            "integralmente", "Simples (CSOSN) - Nota original",
            "continua a nota", "\u2022 102 - Sem credito",
        ])
        self.assertEqual(parsed["cst"][0]["codigo"], "00")
        self.assertEqual(parsed["cst"][0]["descricao"], "Tributada integralmente")
        self.assertIn("continua a nota", parsed["notas_do_documento"]["csosn"])
        self.assertNotIn("continua", parsed["cst"][0]["descricao"])

    def test_cfop_continues_across_pages_and_distinguishes_headings(self):
        parsed = parse_cfop_pages([
            "Tabela CFOP\n1.000 - ENTRADAS\n1.400 - SUBSTITUICAO\n1.410 - Devolucao com",
            "substituicao tributaria\n1.411 - Outra devolucao",
        ])
        self.assertEqual([r["tipo"] for r in parsed], ["grupo", "subgrupo", "cfop", "cfop"])
        self.assertEqual(parsed[2]["paginas_fonte"], [1, 2])
        self.assertEqual(parsed[2]["descricao"], "Devolucao com substituicao tributaria")

    def test_cest_preserves_prefix_missing_unit_and_unusual_item(self):
        row = cest_cells_to_record(["42737", "01.001.00", "0210.1", "1", "Segmento", "Descricao", "", ""], 16, 1)
        self.assertEqual(row["codigo"], "0100100")
        self.assertEqual(row["ncm"], "02101")
        self.assertEqual(row["item"], "42737")
        self.assertIsNone(row["unidade_tributavel"])
        self.assertEqual(len(row["alertas"]), 2)

    def test_cest_rejects_merged_rows(self):
        with self.assertRaises(ValueError):
            cest_cells_to_record(["1.0", "01.001.00 01.002.00", "0210.1", "1", "Segmento", "Descricao", "KG", "QUILOGRAMA"], 1, 1)

    def test_cest_independent_verification_detects_text_loss(self):
        rows = [["1.0", "01.001.00", "0210.1", "1", "Segmento", "Descricao", "KG", "QUILOGRAMA"]]
        text = " ".join(rows[0])
        verify_cest_page(rows, text, 2)
        with self.assertRaises(ValueError):
            verify_cest_page(rows, text + " PERDIDO", 2)

    def test_generated_jsons_have_source_and_are_not_fiscal_approval(self):
        for name in ["cst_csosn.json", "cfop.json", "cest.json"]:
            with self.subTest(name=name):
                doc = json.loads((OUTPUT / name).read_text(encoding="utf-8"))
                self.assertEqual(doc["validacao_fiscal"]["status"], "NAO_VALIDADA")
                self.assertIsNone(doc["validacao_fiscal"]["vigente_em"])
                self.assertRegex(doc["fonte"]["sha256"], r"^[a-f0-9]{64}$")
                self.assertEqual(doc["fonte"]["data_conversao"], "2026-09-25")

    def test_generated_cst_counts_and_original_notes(self):
        doc = json.loads((OUTPUT / "cst_csosn.json").read_text(encoding="utf-8"))
        self.assertEqual(doc["resumo"], {"origens": 8, "cst": 11, "csosn": 10})
        self.assertEqual(doc["cst"][0]["codigo"], "00")
        self.assertNotIn("8", [r["codigo"] for r in doc["origens"]])
        self.assertIn("NF-eletr", doc["notas_do_documento"]["csosn"])

    def test_generated_cfop_counts_and_real_page_continuations(self):
        doc = json.loads((OUTPUT / "cfop.json").read_text(encoding="utf-8"))
        self.assertEqual(doc["resumo"], {"total_registros": 608, "grupo": 6, "subgrupo": 61, "cfop": 541})
        rows = {r["codigo"]: r for r in doc["registros"]}
        self.assertEqual(rows["2410"]["paginas_fonte"], [4, 5])
        self.assertTrue(rows["2410"]["descricao"].endswith("substitui\u00e7\u00e3o tribut\u00e1ria"))
        self.assertEqual(rows["2919"]["paginas_fonte"], [5, 6])
        self.assertEqual(rows["6412"]["paginas_fonte"], [11, 12])
        self.assertEqual(len(rows), len(doc["registros"]))

    def test_generated_cest_counts_relations_and_nulls(self):
        doc = json.loads((OUTPUT / "cest.json").read_text(encoding="utf-8"))
        rows = doc["registros"]
        self.assertEqual(len(rows), 1148)
        self.assertEqual(len({r["codigo"] for r in rows}), 885)
        self.assertEqual(len({(r["codigo"], r["ncm"]) for r in rows}), 1148)
        self.assertEqual(sum(r["unidade_tributavel"] is None for r in rows), 362)
        self.assertEqual(sum("ITEM_SEM_DECIMAL_NO_PDF" in r["alertas"] for r in rows), 59)
        self.assertEqual(sum(r["registros"] for r in doc["resumo"]["por_pagina"]), 1148)
        self.assertEqual({r["pagina_fonte"] for r in rows}, set(range(1, 50)))
        self.assertEqual(len([r for r in rows if r["codigo"] == "0100100"]), 2)
        for row in rows:
            self.assertRegex(row["codigo"], r"^\d{7}$")
            self.assertEqual(row["ncm"], row["ncm_formatado"].replace(".", ""))
            self.assertTrue(row["descricao"])


if __name__ == "__main__":
    unittest.main()
