import { describe, expect, it } from "vitest";
import type { FiscalRuleSimulation, SaleRecord } from "./coreflowRepository";
import { previewSaleItem, previewSaleTotals, ruleSnapshotComparison, ruleSnapshotDifferences, saleBusinessDate } from "./fiscalSalePreview";

const sale: SaleRecord = {
  id: "test-sale", numero: "TESTE001", data: "30/09/2026", createdAt: "2026-09-30T14:00:00Z",
  usuarioId: "operator", subtotal: 258, descontoTotal: 10, total: 248, formaPagamento: "Pix",
  statusVenda: "FINALIZADA", statusFiscal: "NAO_EMITIDA", estoqueBaixado: true,
  itens: [{
    id: "item", produtoId: "product", codigo: "001", descricao: "Camiseta", quantidade: 2,
    valorUnitario: 130, desconto: 2, total: 258, ncm: "61091000", cfop: "5102", origem: "0",
    csosn: "102", unidadeComercialFiscal: "UN", pisSituacaoTributaria: "49", cofinsSituacaoTributaria: "49"
  }]
};

describe("read-only fiscal sale preview", () => {
  it("checks commercial cents without treating them as calculated taxes", () => {
    expect(previewSaleItem(sale.itens[0])).toEqual({ issues: [], gross: 260, itemDiscount: 2, net: 258 });
    expect(previewSaleTotals(sale)).toBe(true);
    expect(previewSaleTotals({ ...sale, total: 247.99 })).toBe(false);
    expect(previewSaleTotals({ ...sale, subtotal: 259 })).toBe(false);
  });

  it("uses the sale date for rule comparison, falling back to creation date", () => {
    expect(saleBusinessDate(sale)).toBe("2026-09-30");
    expect(saleBusinessDate({ data: "24/09/2026 14:30", createdAt: "2026-09-25T01:30:00Z" })).toBe("2026-09-24");
    expect(saleBusinessDate({ data: "", createdAt: "2026-09-25T01:30:00Z" })).toBe("2026-09-25");
  });

  it("flags missing fiscal data and invalid commercial amounts", () => {
    expect(previewSaleItem({ ...sale.itens[0], ncm: "", pisSituacaoTributaria: "" }).issues).toEqual(expect.arrayContaining(["NCM com 8 dígitos", "CST do PIS com 2 dígitos"]));
    expect(previewSaleItem({ ...sale.itens[0], total: 300 }).issues).toContain("Valores comerciais do item divergentes");
  });

  it("compares a current rule with the sale snapshot without modifying either", () => {
    const simulation: FiscalRuleSimulation = {
      status: "REGRA", regra_id: "rule", nome: "Varejo", versao: 2,
      resultado: { ncm: "61091000", cfop: "5101", origem: "0", csosn: "102", pis_cst: "49", cofins_cst: "49" },
      trace: [{ id: "rule", versao: 2, prioridade: 1 }], somente_simulacao: true
    };
    expect(ruleSnapshotDifferences(sale.itens[0], simulation)).toEqual(["CFOP"]);
    expect(ruleSnapshotComparison(sale.itens[0], simulation)).toEqual([{ label: "CFOP", sale: "5102", rule: "5101" }]);
    expect(ruleSnapshotComparison({ ...sale.itens[0], cfop: "" }, simulation)).toEqual([{ label: "CFOP", sale: "-", rule: "5101" }]);
    expect(ruleSnapshotDifferences(sale.itens[0], { ...simulation, status: "SEM_REGRA" })).toEqual([]);
    expect(sale.itens[0].cfop).toBe("5102");
  });
});
