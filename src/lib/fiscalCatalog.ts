export const FISCAL_CATALOG_VERSION = "2026-09-25";

export interface CatalogEntry {
  code: string;
  description: string;
  context?: string;
  validFrom?: string;
  validTo?: string;
  ncmPrefixes?: string[];
  segment?: string;
  excludedUfs?: string[];
}

export interface FiscalCatalog {
  schemaVersion: 1;
  snapshotDate: string;
  status: "official_snapshot" | "normative_reference" | "technical_table_pending" | "consolidation_pending";
  source: { url: string; sha256: string };
  taxAssignmentValidated: false;
  entries?: CatalogEntry[];
  cst?: CatalogEntry[];
  csosn?: CatalogEntry[];
  origem?: CatalogEntry[];
  crt?: CatalogEntry[];
}

export type CatalogKind = "ncm" | "cfop" | "cest" | "situacoes";
export interface ProductFiscalFields {
  ncm: string;
  cest: string;
  cfop: string;
  origem: string;
  cst: string;
  csosn: string;
}

export function emptyFiscalFields(ncm = ""): ProductFiscalFields {
  return { ncm: codeDigits(ncm), cest: "", cfop: "", origem: "", cst: "", csosn: "" };
}

export function codeDigits(value: string): string {
  return value.replace(/[^0-9]/g, "");
}

function normalize(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
}

export function entryEffectiveAt(entry: CatalogEntry, date: string, uf?: string): boolean {
  return (!entry.validFrom || entry.validFrom <= date)
    && (!entry.validTo || entry.validTo >= date)
    && !(uf && entry.excludedUfs?.includes(uf.toUpperCase()));
}

export function cestMatchesNcm(entry: CatalogEntry, ncm: string): boolean {
  const code = codeDigits(ncm);
  return code.length === 8 && Boolean(entry.ncmPrefixes?.some((prefix) => code.startsWith(prefix)));
}

export function productNcmChange(current: ProductFiscalFields, ncm: string): Partial<ProductFiscalFields> {
  const normalized = codeDigits(ncm).slice(0, 8);
  return normalized === codeDigits(current.ncm) ? { ncm: normalized } : { ncm: normalized, cest: "" };
}

export function cestCandidates(entries: CatalogEntry[], ncm: string, date: string, query = ""): CatalogEntry[] {
  if (codeDigits(ncm).length !== 8) return [];
  return searchCatalog(entries, query, { date, ncm, limit: entries.length });
}

const indexes = new WeakMap<CatalogEntry[], { entry: CatalogEntry; text: string }[]>();

export function searchCatalog(entries: CatalogEntry[], query: string, options: { date: string; ncm?: string; uf?: string; limit?: number }): CatalogEntry[] {
  let index = indexes.get(entries);
  if (!index) {
    index = entries.map((entry) => ({ entry, text: normalize(`${entry.description} ${entry.context ?? ""} ${entry.segment ?? ""}`) }));
    indexes.set(entries, index);
  }
  const terms = normalize(query).split(/\s+/).filter(Boolean);
  const numeric = /^[\d.\s]+$/.test(query.trim()) ? codeDigits(query) : "";
  return index.filter(({ entry, text }) => entryEffectiveAt(entry, options.date, options.uf)
    && (!options.ncm || cestMatchesNcm(entry, options.ncm))
    && (numeric ? entry.code.startsWith(numeric) : terms.every((term) => text.includes(term) || entry.code.includes(term))))
    .slice(0, options.limit ?? 20).map(({ entry }) => entry);
}

export function catalogAllowsSelection(catalog: FiscalCatalog): boolean {
  return catalog.status !== "consolidation_pending";
}

export function parseCatalog(value: unknown, kind: CatalogKind): FiscalCatalog {
  const catalog = value as FiscalCatalog;
  const expectedStatus: Record<CatalogKind, FiscalCatalog["status"]> = {
    ncm: "official_snapshot", cfop: "technical_table_pending", cest: "consolidation_pending", situacoes: "normative_reference"
  };
  if (!catalog || catalog.schemaVersion !== 1 || catalog.snapshotDate !== FISCAL_CATALOG_VERSION
    || catalog.status !== expectedStatus[kind] || catalog.taxAssignmentValidated !== false
    || !catalog.source || !/^https:\/\//.test(catalog.source.url)) {
    throw new Error("Versão do catálogo fiscal não reconhecida.");
  }
  const groups = kind === "situacoes" ? [catalog.cst, catalog.csosn, catalog.origem, catalog.crt] : [catalog.entries];
  const widths = kind === "situacoes" ? [2, 3, 1, 1] : [{ ncm: 8, cfop: 4, cest: 7 }[kind]];
  if (groups.some((group, position) => !Array.isArray(group) || !group.length
    || group.some((entry) => !entry || typeof entry.code !== "string" || !new RegExp(`^\\d{${widths[position]}}$`).test(entry.code)
      || typeof entry.description !== "string" || !entry.description.trim()
      || (entry.context !== undefined && typeof entry.context !== "string")
      || [entry.validFrom, entry.validTo].some((date) => date !== undefined && (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)))
      || (entry.ncmPrefixes !== undefined && (!Array.isArray(entry.ncmPrefixes) || entry.ncmPrefixes.some((n) => typeof n !== "string" || !/^(?:\d{2}|\d{4,8})$/.test(n)))))
    || new Set(group.map((entry) => entry.code)).size !== group.length)) {
    throw new Error("Conteúdo do catálogo fiscal inválido.");
  }
  return catalog;
}

const requests = new Map<CatalogKind, Promise<FiscalCatalog>>();

export function loadFiscalCatalog(kind: CatalogKind): Promise<FiscalCatalog> {
  let request = requests.get(kind);
  if (!request) {
    request = fetch(`${import.meta.env.BASE_URL}fiscal/${FISCAL_CATALOG_VERSION}/${kind}.json`)
      .then(async (response) => {
        if (!response.ok) throw new Error("Catálogo fiscal indisponível.");
        return parseCatalog(await response.json(), kind);
      }).catch((error) => {
        requests.delete(kind);
        throw error;
      });
    requests.set(kind, request);
  }
  return request;
}
