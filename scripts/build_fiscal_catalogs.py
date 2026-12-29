"""Build reference catalogs from pinned official snapshots, without tax inference."""

import hashlib
import json
import re
import unicodedata
from collections import Counter
from datetime import datetime
from pathlib import Path

from lxml import html

ROOT = Path(__file__).resolve().parents[1]
VERSION = "2026-09-25"
SOURCE = ROOT / "output/fiscal" / f"fontes-oficiais-{VERSION}"
TARGET = ROOT / "public/fiscal" / VERSION
AUDIT = ROOT / "output/fiscal" / f"catalogos-{VERSION}"


def text(node):
    return " ".join(node.itertext()).split()


def plain(node):
    return " ".join(text(node))


def clean(value):
    fragment = html.fragment_fromstring(value, create_parent="div")
    for element in fragment.xpath('.//script | .//style'):
        element.drop_tree()
    return plain(fragment)


def digits(value):
    return re.sub(r"[^0-9]", "", value)


def folded(value):
    return "".join(c for c in unicodedata.normalize("NFD", value.lower()) if not unicodedata.combining(c))


def ncm_prefixes(reference):
    if folded(reference).startswith(("capitulo ", "capitulos ")):
        return re.findall(r"\b\d{2}\b", reference)
    return [digits(n) for n in re.findall(r"\d{4}(?:\.\d{1,2}){0,2}", reference)]


def historical(node):
    return any("verde" in c.lower() or "redacaoant" in c.lower() or "redaoant" in c.lower()
               for c in [node.get("class", ""), *node.xpath('.//@class')])


def body(filename):
    nodes = html.parse(str(SOURCE / filename)).xpath('//*[@id="parent-fieldname-text"]')
    assert len(nodes) == 1, f"Unrecognized source: {filename}"
    return nodes[0]


def entry(code, description, **extra):
    return {"code": code, "description": description, **extra}


def parse_ncm():
    source = json.loads((SOURCE / "ncm.json").read_text(encoding="utf-8"))
    assert source["Data_Ultima_Atualizacao_NCM"] == "Vigente em 25/09/2026"
    nodes = {}
    for row in source["Nomenclaturas"]:
        code = digits(row["Codigo"])
        assert code not in nodes, f"Duplicate NCM: {code}"
        nodes[code] = row
    result = []
    for code, row in nodes.items():
        if len(code) != 8:
            continue
        start = datetime.strptime(row["Data_Inicio"], "%d/%m/%Y").date().isoformat()
        end = datetime.strptime(row["Data_Fim"], "%d/%m/%Y").date().isoformat()
        assert start <= VERSION <= end, f"NCM outside snapshot: {code}"
        ancestors = [nodes[code[:i]] for i in range(2, 8) if code[:i] in nodes]
        context = " > ".join(clean(n["Descricao"]).lstrip("- ") for n in [*ancestors, row])
        result.append(entry(code, clean(row["Descricao"]).lstrip("- "), context=context,
                            validFrom=start, validTo=end))
    assert len(result) == 10515
    return result


def parse_situations():
    source = body("cst-csosn-origem-crt-sinief.html")
    tables = source.xpath('.//table')
    assert len(tables) == 3
    excluded = []

    def table_rows(table, width):
        candidates = []
        revoked = set()
        for row in table.xpath('.//tr'):
            cells = row.xpath('./td')
            if len(cells) != 2 or not re.fullmatch(rf"\d{{{width}}}", plain(cells[0])):
                continue
            code, description = plain(cells[0]), plain(cells[1])
            paragraphs = [plain(p) for p in cells[1].xpath('./p') if plain(p)]
            record = entry(code, paragraphs[0], context=" ".join(paragraphs[1:]))
            if description == "REVOGADO":
                revoked.add(code)
            if historical(row) or description == "REVOGADO":
                excluded.append({**record, "reason": "historical_or_revoked"})
            else:
                candidates.append(record)
        return [r for r in candidates if r["code"] not in revoked], sorted(revoked)

    cst, revoked = table_rows(tables[0], 2)
    csosn, _ = table_rows(tables[2], 3)
    origens, crt = [], []
    for p in source.xpath('./p[@class="TextoAcordo"]'):
        match = re.fullmatch(r"([0-8])\s*-\s*(.+)", plain(p))
        if not match:
            continue
        code, description = match.groups()
        if description.startswith(("Nacional", "Estrangeira")):
            origens.append(entry(code, description))
        elif description.startswith(("Simples Nacional", "Regime Normal")):
            crt.append(entry(code, description))
    assert len(cst) == 15 and len(csosn) == 10 and len(origens) == 9 and len(crt) == 4
    assert revoked == ["12", "13", "52", "72", "74"]
    return {"cst": cst, "csosn": csosn, "origem": origens, "crt": crt}, excluded


def parse_cfop():
    source = body("cfop-anexo-ii-confaz.html")
    entries, excluded = [], []
    current = None
    for p in source.xpath('./p'):
        value = plain(p)
        match = re.match(r"^(\d\.\d{3})\s*[-\u2013]\s*(.+)", value)
        if historical(p):
            if match:
                excluded.append(entry(digits(match[1]), match[2], reason="historical"))
            continue
        if match:
            code = digits(match[1])
            description, marker, context = match[2].partition("Classificam-se")
            current = entry(code, description.strip(), context=(marker + context).strip())
            if not code.endswith("00"):
                entries.append(current)
        elif current and value.startswith("Classificam-se"):
            current["context"] = " ".join(filter(None, [current["context"], value]))
    assert all(r["description"] and r["context"] for r in entries)
    assert {"1128", "1131", "5102"} <= {r["code"] for r in entries}
    return entries, excluded


def parse_cest():
    tables = body("cest-convenio-142-18.html").xpath('.//table')
    assert len(tables) == 31
    segments = {}
    for row in tables[0].xpath('.//tr')[1:]:
        cells = row.xpath('./td')
        segments[plain(cells[2])] = plain(cells[1])
    candidates, excluded = [], []
    # Only the 25 segment annexes; Annex XXVII repeats codes for another purpose.
    for table in tables[1:26]:
        for row in table.xpath('.//tr'):
            cells = row.xpath('./td')
            if len(cells) < 4 or not re.fullmatch(r"\d{2}\.\d{3}\.\d{2}", plain(cells[1])):
                continue
            code, description = digits(plain(cells[1])), plain(cells[3])
            prefixes = ncm_prefixes(plain(cells[2]))
            record = entry(code, description, ncmPrefixes=prefixes,
                           segment=segments[code[:2]])
            if historical(row) or "REVOGADO" in description:
                excluded.append({**record, "reason": "historical_or_revoked"})
            elif not prefixes:
                excluded.append({**record, "reason": "missing_ncm"})
            else:
                candidates.append(record)
    # Conflicting black-text rows exist in the source. Quarantine, never guess.
    duplicates = {code for code, count in Counter(r["code"] for r in candidates).items() if count > 1}
    entries = []
    for record in candidates:
        if record["code"] in duplicates:
            excluded.append({**record, "reason": "ambiguous_source"})
        else:
            entries.append(record)
    future = []
    for row in body("cest-alteracao-107-26-efeitos-futuros.html").xpath('.//tr'):
        cells = row.xpath('./td')
        if len(cells) == 4 and re.fullmatch(r"\d{2}\.\d{3}\.\d{2}", plain(cells[1])):
            future.append(entry(digits(plain(cells[1])), plain(cells[3]),
                                ncmPrefixes=[digits(plain(cells[2]))], validFrom="2026-11-01",
                                excludedUfs=["SP"], act="Convenio ICMS 107/26"))
    assert len(future) == 5
    return entries, excluded, future


def build():
    manifest = json.loads((SOURCE / "manifesto.json").read_text(encoding="utf-8"))
    for src in manifest["arquivos"]:
        actual = hashlib.sha256((SOURCE / src["arquivo"]).read_bytes()).hexdigest()
        assert actual == src["sha256"], f"Source changed; review required: {src['arquivo']}"
    situations, excluded_situations = parse_situations()
    cfop, excluded_cfop = parse_cfop()
    cest, excluded_cest, future = parse_cest()
    sources = {s["arquivo"]: {"url": s["url"], "sha256": s["sha256"]} for s in manifest["arquivos"]}

    def catalog(status, filename, **data):
        return {"schemaVersion": 1, "snapshotDate": VERSION, "status": status,
                "source": sources[filename], "taxAssignmentValidated": False, **data}

    result = {
        "ncm": catalog("official_snapshot", "ncm.json", entries=parse_ncm()),
        "situacoes": catalog("normative_reference", "cst-csosn-origem-crt-sinief.html", **situations),
        "cfop": catalog("technical_table_pending", "cfop-anexo-ii-confaz.html", entries=cfop),
        "cest": catalog("consolidation_pending", "cest-convenio-142-18.html", entries=cest),
    }
    for cat in result.values():
        for key, value in cat.items():
            if isinstance(value, list):
                assert len(value) == len({r["code"] for r in value}), f"Duplicate entries: {key}"
    audit = {"snapshotDate": VERSION, "excludedSituations": excluded_situations,
             "excludedCfop": excluded_cfop, "excludedCest": excluded_cest, "futureCest": future,
             "limitations": ["CEST consolidation is not certified; reference only, no automatic assignment",
                             "CFOP technical table September 2026 download is pending",
                             "No NCM-to-tax-regime or CST/CSOSN conversion rules"]}
    return result, audit


def main():
    result, audit = build()
    TARGET.mkdir(parents=True, exist_ok=True)
    AUDIT.mkdir(parents=True, exist_ok=True)
    for name, data in result.items():
        (TARGET / f"{name}.json").write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
        print(name, {k: len(v) for k, v in data.items() if isinstance(v, list)})
    (AUDIT / "auditoria.json").write_text(json.dumps(audit, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
