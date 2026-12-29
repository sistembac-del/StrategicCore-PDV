"""Convert the three supplied reference PDFs without applying fiscal rules.

Requires pdfplumber and pypdf. The CEST layout is specific to the supplied PDF;
independent text/row checks fail closed if the source layout changes.
"""

import argparse
import hashlib
import json
import re
import unicodedata
from collections import Counter
from datetime import date
from pathlib import Path

import pdfplumber
from pypdf import PdfReader


CFOP = re.compile(r"^([123567]\.\d{3})\s*-\s*(.+)$")
BULLET = re.compile(r"^[\u2022\uf0b7]\s*(\d{1,3})\s*-\s*(.+)$")
CEST = re.compile(r"\d{2}\.\d{3}\.\d{2}")
ITEM = re.compile(r"\d+(?:\.\d+)?")
CEST_TEXT_ROW = re.compile(
    r"^\s*(\d+(?:\.\d+)?)\s+(\d{2}\.\d{3}\.\d{2})"
    r"\s+(\d[\d.]*)\s+(\d{1,2})\b", re.MULTILINE
)
CEST_COLUMNS = [89, 157, 251, 340, 491, 834, 916]


def compact(text):
    return " ".join(text.split())


def canonical(text):
    return re.sub(r"\s+", "", unicodedata.normalize("NFC", text))


def require(condition, message):
    if not condition:
        raise ValueError(message)


def base_document(path, kind, converted_on):
    reader = PdfReader(path)
    return {
        "versao_formato": 1,
        "tipo": kind,
        "fonte": {
            "arquivo": path.name,
            "sha256": hashlib.sha256(path.read_bytes()).hexdigest(),
            "quantidade_paginas": len(reader.pages),
            "criacao_pdf_metadados": reader.metadata.get("/CreationDate"),
            "data_conversao": converted_on,
        },
        "validacao_fiscal": {
            "status": "NAO_VALIDADA",
            "vigente_em": None,
            "observacao": (
                "Transcricao do PDF fornecido, nao uma tabela fiscal atualizada. "
                "A data de criacao do PDF nao comprova a vigencia das regras. "
                "Conferir fontes oficiais e enquadramento da empresa antes do uso fiscal."
            ),
        },
    }


def parse_cst_lines(lines):
    result = {"origens": [], "cst": [], "csosn": []}
    notes = {"origens": [], "cst": [], "csosn": []}
    section = None
    record = None
    for line in lines:
        line = compact(line)
        if not line or line == "TABELA CST / CSOSN":
            continue
        if line == "Origem":
            section, record = "origens", None
        elif "(CST)" in line:
            section, record = "cst", None
            notes[section].append(line)
        elif line.startswith("Simples (CSOSN)"):
            section, record = "csosn", None
            notes[section].append(line)
        elif match := BULLET.fullmatch(line):
            require(section is not None, "CST: codigo fora de uma secao")
            code, description = match.groups()
            expected_length = {"origens": 1, "cst": 2, "csosn": 3}[section]
            require(len(code) == expected_length, f"CST: codigo inesperado {code}")
            record = {"codigo": code, "descricao": description, "pagina_fonte": 1}
            result[section].append(record)
        elif record is not None:
            record["descricao"] += " " + line
        elif section is not None:
            notes[section].append(line)
        else:
            raise ValueError(f"CST: linha nao reconhecida: {line}")
    result["notas_do_documento"] = {key: compact(" ".join(value)) for key, value in notes.items() if value}
    return result


def convert_cst(path, converted_on):
    doc = base_document(path, "CST_CSOSN", converted_on)
    with pdfplumber.open(path) as pdf:
        require(len(pdf.pages) == 1, "CST: numero de paginas mudou")
        extracted = parse_cst_lines(pdf.pages[0].extract_text().splitlines())
    independent = parse_cst_lines(PdfReader(path).pages[0].extract_text().splitlines())
    for section in ("origens", "cst", "csosn"):
        require(canonical(json.dumps(extracted[section], ensure_ascii=False)) ==
                canonical(json.dumps(independent[section], ensure_ascii=False)),
                f"CST: extratores divergem na secao {section}")
        require(len({r["codigo"] for r in extracted[section]}) == len(extracted[section]),
                f"CST: codigo duplicado em {section}")
    doc.update(extracted)
    doc["resumo"] = {key: len(extracted[key]) for key in ("origens", "cst", "csosn")}
    doc["avisos"] = [
        "Origem, CST e CSOSN foram mantidos em listas separadas, sem concatenar codigos.",
        "As notas_do_documento reproduzem explicacoes do PDF antigo; nao sao instrucoes para o XML atual.",
        "Somente codigos presentes no PDF foram transcritos; nao foram adicionados codigos ausentes.",
    ]
    return doc


def parse_cfop_pages(pages):
    records = []
    for page_no, text in enumerate(pages, 1):
        for line in text.splitlines():
            line = compact(line)
            if not line:
                continue
            if match := CFOP.fullmatch(line):
                formatted, description = match.groups()
                records.append({
                    "codigo": formatted.replace(".", ""),
                    "codigo_formatado": formatted,
                    "descricao": description,
                    "paginas_fonte": [page_no],
                })
            elif records:
                records[-1]["descricao"] += " " + line
                if page_no not in records[-1]["paginas_fonte"]:
                    records[-1]["paginas_fonte"].append(page_no)
    for row in records:
        row["tipo"] = "grupo" if row["codigo"].endswith("000") else (
            "subgrupo" if row["descricao"].isupper() else "cfop"
        )
    return records


def convert_cfop(path, converted_on):
    doc = base_document(path, "CFOP", converted_on)
    with pdfplumber.open(path) as pdf:
        records = parse_cfop_pages([p.extract_text() for p in pdf.pages])
    independent = parse_cfop_pages([p.extract_text() for p in PdfReader(path).pages])
    require(canonical(json.dumps(records, ensure_ascii=False)) ==
            canonical(json.dumps(independent, ensure_ascii=False)), "CFOP: extratores divergem")
    require(len({r["codigo"] for r in records}) == len(records), "CFOP: codigo duplicado")
    require(all(r["descricao"] for r in records), "CFOP: descricao vazia")
    doc["registros"] = records
    doc["resumo"] = {"total_registros": len(records), **dict(Counter(r["tipo"] for r in records))}
    doc["avisos"] = [
        "Titulos de grupo/subgrupo foram preservados e separados dos codigos de operacao pelo campo tipo.",
        "Textos continuados na pagina seguinte foram reunidos; paginas_fonte conserva a rastreabilidade.",
        "Nao foi atribuida compatibilidade automatica com NFC-e, regime tributario ou tipo de venda.",
    ]
    return doc


def cest_cells_to_record(cells, page_no, row_no):
    item, cest, ncm, segment_id, segment, description, unit, unit_description = cells
    require(ITEM.fullmatch(item), f"CEST: ITEM invalido na pagina {page_no}: {item}")
    require(CEST.fullmatch(cest), f"CEST: codigo invalido na pagina {page_no}: {cest}")
    require(re.fullmatch(r"\d[\d.]*", ncm), f"CEST: NCM ilegivel: {ncm}")
    require(re.fullmatch(r"\d{1,2}", segment_id), f"CEST: segmento ilegivel: {segment_id}")
    require(segment and description, f"CEST: texto ausente na pagina {page_no}, linha {row_no}")
    alerts = []
    if "." not in item:
        alerts.append("ITEM_SEM_DECIMAL_NO_PDF")
    if not unit:
        alerts.append("UNIDADE_TRIBUTAVEL_AUSENTE_NO_PDF")
    return {
        "item": item,
        "codigo": cest.replace(".", ""),
        "codigo_formatado": cest,
        "ncm": ncm.replace(".", ""),
        "ncm_formatado": ncm,
        "ncm_quantidade_digitos": len(ncm.replace(".", "")),
        "segmento_id": segment_id,
        "segmento": segment,
        "descricao": description,
        "unidade_tributavel": unit or None,
        "descricao_unidade_tributavel": unit_description or None,
        "pagina_fonte": page_no,
        "linha_fonte": row_no,
        "alertas": alerts,
    }


def extract_cest_page(page, page_no):
    # PDF stream order preserves complete cells despite vertically centered rows.
    # Sorting words by visual Y would interleave descriptions of adjacent records.
    words = page.extract_words(use_text_flow=True)
    starts = [i for i, w in enumerate(words) if w["x0"] < CEST_COLUMNS[0] and ITEM.fullmatch(w["text"])]
    require(starts, f"CEST: pagina sem registros: {page_no}")
    require(page_no == 1 or starts[0] == 0, f"CEST: continuacao inesperada na pagina {page_no}")
    raw_rows = []
    for index, start in enumerate(starts):
        stop = starts[index + 1] if index + 1 < len(starts) else len(words)
        columns = [[] for _ in range(8)]
        for word in words[start:stop]:
            if page_no == 1 and word["top"] < 100:
                continue  # The report title appears at the end of the PDF stream.
            column = sum(word["x0"] >= edge for edge in CEST_COLUMNS)
            columns[column].append(word["text"])
        raw_rows.append([compact(" ".join(column)) for column in columns])
    spatial_codes = [w["text"] for w in page.extract_words()
                     if 89 < w["x0"] < 157 and CEST.fullmatch(w["text"])]
    require(spatial_codes == [r[1] for r in raw_rows], f"CEST: contagem/ordem diverge na pagina {page_no}")
    return raw_rows


def verify_cest_page(raw_rows, text, page_no):
    matches = list(CEST_TEXT_ROW.finditer(text))
    require([m.groups() for m in matches] == [tuple(r[:4]) for r in raw_rows],
            f"CEST: extratores divergem nos codigos da pagina {page_no}")
    body = text[matches[0].start():]
    if page_no == 1:
        body = re.sub(r"RESULTADOS\s+DA\s+BUSCA\s*$", "", body)
    require(canonical(body) == canonical(" ".join(" ".join(row) for row in raw_rows)),
            f"CEST: extratores divergem no texto da pagina {page_no}")


def convert_cest(path, converted_on):
    doc = base_document(path, "CEST", converted_on)
    reader = PdfReader(path)
    records, counts = [], []
    with pdfplumber.open(path) as pdf:
        for page_no, page in enumerate(pdf.pages, 1):
            rows = extract_cest_page(page, page_no)
            verify_cest_page(rows, reader.pages[page_no - 1].extract_text(), page_no)
            counts.append({"pagina": page_no, "registros": len(rows)})
            records.extend(cest_cells_to_record(row, page_no, i) for i, row in enumerate(rows, 1))
    doc["registros"] = records
    doc["resumo"] = {
        "total_relacoes": len(records),
        "codigos_cest_distintos": len({r["codigo"] for r in records}),
        "pares_cest_ncm_distintos": len({(r["codigo"], r["ncm"]) for r in records}),
        "segmentos_distintos": len({r["segmento_id"] for r in records}),
        "relacoes_sem_unidade_tributavel": sum(r["unidade_tributavel"] is None for r in records),
        "itens_sem_decimal_no_pdf": sum("ITEM_SEM_DECIMAL_NO_PDF" in r["alertas"] for r in records),
        "por_pagina": counts,
    }
    doc["avisos"] = [
        "Relacoes CEST/NCM foram preservadas individualmente, sem deduplicar por CEST.",
        "NCM pode aparecer como capitulo/prefixo. Nao completar com zeros nem converter para numero.",
        "Codigos e descricoes foram transcritos sem corrigir supostas inconsistencias da fonte.",
        "Ha valores inteiros incomuns em ITEM no PDF, como 42737; foram mantidos como texto e sinalizados.",
        "Unidades ausentes no PDF foram representadas por null, sem inferencia.",
        "Nao assumir que o NCM sozinho determina um CEST ou o enquadramento tributario de um produto.",
    ]
    return doc


def write_json(path, document):
    serialized = json.dumps(document, ensure_ascii=False, indent=2, allow_nan=False) + "\n"
    path.write_text(serialized, encoding="utf-8", newline="\n")
    require(json.loads(path.read_text(encoding="utf-8")) == document, f"JSON diverge apos gravar: {path}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source-dir", type=Path, required=True)
    parser.add_argument("--output-dir", type=Path, default=Path(__file__).resolve().parents[1] / "output" / "fiscal")
    parser.add_argument("--date", default=date.today().isoformat())
    args = parser.parse_args()
    date.fromisoformat(args.date)
    converters = [
        ("CST-CSOSN.pdf", "cst_csosn.json", convert_cst),
        ("tabela_cfop.pdf", "cfop.json", convert_cfop),
        ("TABELA_CEST.pdf", "cest.json", convert_cest),
    ]
    documents = [(output, fn(args.source_dir / source, args.date)) for source, output, fn in converters]
    args.output_dir.mkdir(parents=True, exist_ok=True)
    for name, document in documents:
        write_json(args.output_dir / name, document)
        print(json.dumps({"arquivo": name, "resumo": document["resumo"]}, ensure_ascii=False))


if __name__ == "__main__":
    main()
