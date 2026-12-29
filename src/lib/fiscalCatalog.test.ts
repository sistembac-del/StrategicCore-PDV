import { describe, expect, it, vi, afterEach } from "vitest";
import { catalogAllowsSelection, cestCandidates, cestMatchesNcm, emptyFiscalFields, entryEffectiveAt, loadFiscalCatalog, parseCatalog, productNcmChange, searchCatalog, type CatalogKind } from "./fiscalCatalog";
import ncm from "../../public/fiscal/2026-09-25/ncm.json";
import cfop from "../../public/fiscal/2026-09-25/cfop.json";
import cest from "../../public/fiscal/2026-09-25/cest.json";
import situacoes from "../../public/fiscal/2026-09-25/situacoes.json";

const today = "2026-09-25";
afterEach(() => vi.unstubAllGlobals());

describe("official fiscal references", () => {
  it("validates all generated catalogs and keeps tax assignment unvalidated", () => {
    for (const [kind, source] of Object.entries({ ncm, cfop, cest, situacoes })) {
      expect(parseCatalog(source, kind as CatalogKind).taxAssignmentValidated).toBe(false);
    }
  });
  it("searches formatted codes and inherited descriptions without accents", () => {
    expect(searchCatalog(ncm.entries, "6109.10.00", { date: today })[0].code).toBe("61091000");
    expect(searchCatalog(ncm.entries, "algodao camisetas", { date: today }).map((r) => r.code)).toContain("61091000");
  });
  it("limits results and returns no result for unknown descriptions", () => {
    expect(searchCatalog(ncm.entries, "", { date: today }).length).toBe(20);
    expect(searchCatalog(ncm.entries, "produto inexistente zx12345", { date: today })).toEqual([]);
  });
  it("does not expose future or expired entries", () => {
    const future = { code: "2104601", description: "Teste", validFrom: "2026-11-01", excludedUfs: ["SP"] };
    expect(entryEffectiveAt(future, today)).toBe(false);
    expect(entryEffectiveAt(future, "2026-11-01", "CE")).toBe(true);
    expect(entryEffectiveAt(future, "2026-11-01", "sp")).toBe(false);
    expect(entryEffectiveAt({ ...future, validTo: "2026-12-31" }, "2027-01-01")).toBe(false);
    expect(searchCatalog([future], "", { date: today })).toEqual([]);
  });
  it("uses NCM prefixes only as CEST candidates, never as automatic classification", () => {
    const entry = { code: "0000001", description: "Teste", ncmPrefixes: ["0401"] };
    expect(cestMatchesNcm(entry, "0401.10.10")).toBe(true);
    expect(cestMatchesNcm(entry, "0401")).toBe(false);
    expect(cestMatchesNcm(entry, "61091000")).toBe(false);
    expect(catalogAllowsSelection(parseCatalog(cest, "cest"))).toBe(false);
  });
  it("keeps fiscal fields empty after invoice import except the reported NCM", () => {
    expect(emptyFiscalFields("6109.10.00")).toEqual({ ncm: "61091000", cest: "", cfop: "", origem: "", cst: "", csosn: "" });
    expect(emptyFiscalFields().ncm).toBe("");
  });
  it("returns only the CEST candidates linked to the complete NCM", () => {
    expect(cestCandidates(cest.entries, "0401.10.10", today).map((entry) => entry.code)).toEqual(["1701600", "1701601", "1701902", "1701903"]);
    expect(cestCandidates(cest.entries, "85166000", today).map((entry) => entry.code)).toEqual(["1200200", "2104600", "2104700", "2806300"]);
    expect(cestCandidates(cest.entries, "04011010", today, "2104700")).toEqual([]);
    expect(cestCandidates(cest.entries, "04011010", today, "leite").length).toBeGreaterThan(0);
  });
  it("never falls back to unrelated CEST for an empty, partial or unmatched NCM", () => {
    for (const code of ["", "0401", "99999999"])
      expect(cestCandidates(cest.entries, code, today)).toEqual([]);
  });
  it("includes explicit chapter references without discarding their segment restrictions", () => {
    const results = cestCandidates(cest.entries, "61091000", today);
    expect(results.map((entry) => entry.code)).toEqual(["2805800", "2805900"]);
    expect(results.find((entry) => entry.code === "2805900")?.segment?.toLowerCase()).toContain("porta a porta");
  });
  it("does not return future CEST even if the NCM matches", () => {
    const future = { code: "2104601", description: "Teste", ncmPrefixes: ["8516"], validFrom: "2026-11-01" };
    expect(cestCandidates([future], "85166000", today)).toEqual([]);
  });
  it("clears the old CEST on NCM change but preserves it for formatting-only changes", () => {
    const current = { ...emptyFiscalFields("04011010"), cest: "1701600" };
    expect(productNcmChange(current, "8516.60.00")).toEqual({ ncm: "85166000", cest: "" });
    expect(productNcmChange(current, "")).toEqual({ ncm: "", cest: "" });
    expect(productNcmChange(current, "0401.10.10")).toEqual({ ncm: "04011010" });
  });
  it("rejects malformed catalogs and duplicate codes", () => {
    expect(() => parseCatalog({ ...ncm, schemaVersion: 2 }, "ncm")).toThrow();
    expect(() => parseCatalog({ ...ncm, taxAssignmentValidated: true }, "ncm")).toThrow();
    expect(() => parseCatalog({ ...ncm, entries: [ncm.entries[0], ncm.entries[0]] }, "ncm")).toThrow();
    expect(() => parseCatalog({ ...ncm, entries: [{ ...ncm.entries[0], code: "61" }] }, "ncm")).toThrow();
    expect(() => parseCatalog({ ...cest, entries: [{ code: "1", description: "Teste", ncmPrefixes: [null] }] }, "cest")).toThrow();
  });
  it("allows retry after a failed download and does not cache errors", async () => {
    const fetch = vi.fn().mockResolvedValueOnce({ ok: false }).mockResolvedValueOnce({ ok: true, json: async () => cfop });
    vi.stubGlobal("fetch", fetch);
    await expect(loadFiscalCatalog("cfop")).rejects.toThrow();
    await expect(loadFiscalCatalog("cfop")).resolves.toHaveProperty("status", "technical_table_pending");
    await loadFiscalCatalog("cfop");
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});
