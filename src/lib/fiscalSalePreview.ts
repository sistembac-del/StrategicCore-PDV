import type { FiscalRuleSimulation, SaleItemRecord, SaleRecord } from "./coreflowRepository";
import { fiscalOutputIssues, saleItemFiscalForm } from "./fiscalOutput";

const ruleFields: Array<[string, string, (item: SaleItemRecord) => string | undefined]> = [
  ["ncm", "NCM", (item) => item.ncm],
  ["cest", "CEST", (item) => item.cest],
  ["cfop", "CFOP", (item) => item.cfop],
  ["origem", "Origem", (item) => item.origem],
  ["csosn", "CSOSN", (item) => item.csosn],
  ["cst", "CST ICMS", (item) => item.cst],
  ["pis_cst", "CST PIS", (item) => item.pisSituacaoTributaria],
  ["cofins_cst", "CST COFINS", (item) => item.cofinsSituacaoTributaria]
];

export function previewSaleItem(item: SaleItemRecord) {
  const grossCents = Math.round(item.quantidade * item.valorUnitario * 100);
  const netCents = Math.round(item.total * 100);
  const issues = fiscalOutputIssues(saleItemFiscalForm(item));
  if (!Number.isFinite(grossCents) || !Number.isFinite(netCents) || netCents < 0 || netCents > grossCents) {
    issues.push("Valores comerciais do item divergentes");
  }
  return {
    issues,
    gross: grossCents / 100,
    itemDiscount: (grossCents - netCents) / 100,
    net: netCents / 100
  };
}

export function previewSaleTotals(sale: SaleRecord) {
  const itemsCents = sale.itens.reduce((sum, item) => sum + Math.round(item.total * 100), 0);
  const subtotalCents = Math.round(sale.subtotal * 100);
  const discountCents = Math.round(sale.descontoTotal * 100);
  const totalCents = Math.round(sale.total * 100);
  return Number.isFinite(itemsCents) && itemsCents === subtotalCents &&
    Number.isFinite(discountCents) && discountCents >= 0 &&
    Number.isFinite(totalCents) && totalCents > 0 && subtotalCents - discountCents === totalCents;
}

export function saleBusinessDate(sale: Pick<SaleRecord, "data" | "createdAt">) {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})/.exec(sale.data);
  return match ? `${match[3]}-${match[2]}-${match[1]}` : sale.createdAt.slice(0, 10);
}

export function ruleSnapshotComparison(item: SaleItemRecord, simulation: FiscalRuleSimulation) {
  if (simulation.status !== "REGRA" || !simulation.resultado) return [];
  return ruleFields.flatMap(([key, label, value]) => {
    const rule = String(simulation.resultado?.[key] ?? "").trim();
    const sale = String(value(item) ?? "").trim();
    return rule && rule !== sale ? [{ label, sale: sale || "-", rule }] : [];
  });
}

export function ruleSnapshotDifferences(item: SaleItemRecord, simulation: FiscalRuleSimulation) {
  return ruleSnapshotComparison(item, simulation).map(({ label }) => label);
}
