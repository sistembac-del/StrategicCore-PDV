import type { Product } from "../types";
import type { SaleItemRecord } from "./coreflowRepository";

export interface FiscalOutputForm {
  ncm: string;
  cest: string;
  cfop: string;
  origem: string;
  csosn: string;
  cst: string;
  aliquotaIcms: string;
  unidadeComercialFiscal: string;
  pisSituacaoTributaria: string;
  cofinsSituacaoTributaria: string;
  pisAliquotaPorcentual: string;
  cofinsAliquotaPorcentual: string;
  fiscalSaidaObservacao: string;
}

export function fiscalOutputForm(product: Product): FiscalOutputForm {
  return {
    ncm: product.ncm ?? "", cest: product.cest ?? "", cfop: product.cfop ?? "",
    origem: product.origem ?? "", csosn: product.csosn ?? "", cst: product.cst ?? "",
    aliquotaIcms: product.aliquotaIcms?.toString() ?? "",
    unidadeComercialFiscal: product.unidadeComercialFiscal || product.unidade || "UN",
    pisSituacaoTributaria: product.pisSituacaoTributaria ?? "",
    cofinsSituacaoTributaria: product.cofinsSituacaoTributaria ?? "",
    pisAliquotaPorcentual: product.pisAliquotaPorcentual?.toString() ?? "",
    cofinsAliquotaPorcentual: product.cofinsAliquotaPorcentual?.toString() ?? "",
    fiscalSaidaObservacao: product.fiscalSaidaObservacao ?? ""
  };
}

export function saleItemFiscalForm(item: SaleItemRecord): FiscalOutputForm {
  return {
    ncm: item.ncm ?? "", cest: item.cest ?? "", cfop: item.cfop ?? "",
    origem: item.origem ?? "", csosn: item.csosn ?? "", cst: item.cst ?? "",
    aliquotaIcms: item.aliquotaIcms?.toString() ?? "",
    unidadeComercialFiscal: item.unidadeComercialFiscal ?? "",
    pisSituacaoTributaria: item.pisSituacaoTributaria ?? "",
    cofinsSituacaoTributaria: item.cofinsSituacaoTributaria ?? "",
    pisAliquotaPorcentual: item.pisAliquotaPorcentual?.toString() ?? "",
    cofinsAliquotaPorcentual: item.cofinsAliquotaPorcentual?.toString() ?? "",
    fiscalSaidaObservacao: ""
  };
}

export function fiscalOutputIssues(form: FiscalOutputForm): string[] {
  const issues: string[] = [];
  if (!/^\d{8}$/.test(form.ncm)) issues.push("NCM com 8 dígitos");
  if (form.cest && !/^\d{7}$/.test(form.cest)) issues.push("CEST com 7 dígitos");
  if (!/^5\d{3}$/.test(form.cfop)) issues.push("CFOP de venda interna com 4 dígitos (5xxx)");
  if (!/^[0-8]$/.test(form.origem)) issues.push("Origem da mercadoria");
  if (Boolean(form.csosn) === Boolean(form.cst) || (form.csosn && !/^\d{3}$/.test(form.csosn)) || (form.cst && !/^\d{2}$/.test(form.cst))) {
    issues.push("CST do ICMS ou CSOSN, apenas um deles");
  }
  if (!/^[A-Z0-9]{1,6}$/.test(form.unidadeComercialFiscal)) issues.push("Unidade comercial fiscal");
  if (!/^\d{2}$/.test(form.pisSituacaoTributaria)) issues.push("CST do PIS com 2 dígitos");
  if (!/^\d{2}$/.test(form.cofinsSituacaoTributaria)) issues.push("CST do COFINS com 2 dígitos");
  for (const [label, value] of [
    ["Alíquota ICMS", form.aliquotaIcms],
    ["Alíquota PIS", form.pisAliquotaPorcentual],
    ["Alíquota COFINS", form.cofinsAliquotaPorcentual]
  ]) {
    if (value && (!/^\d+(\.\d{1,4})?$/.test(value) || Number(value) > 100)) issues.push(`${label} entre 0 e 100%`);
  }
  return issues;
}

export function needsFederalCalculation(form: FiscalOutputForm) {
  return [form.pisSituacaoTributaria, form.cofinsSituacaoTributaria].some((code) => ["01", "02", "03"].includes(code));
}

export function fiscalOutputFromRule(product: Product, result: Record<string, string>) {
  const current = fiscalOutputForm(product);
  if (!/^\d{8}$/.test(current.ncm) || result.ncm !== current.ncm) {
    return { form: null, issues: ["O NCM da regra deve ser igual ao NCM conferido no produto."] };
  }

  const form: FiscalOutputForm = {
    ...current,
    cfop: result.cfop ?? "",
    origem: result.origem ?? "",
    csosn: result.csosn ?? "",
    cst: result.cst ?? "",
    pisSituacaoTributaria: result.pis_cst ?? "",
    cofinsSituacaoTributaria: result.cofins_cst ?? ""
  };
  if (current.cfop !== form.cfop || current.origem !== form.origem || current.csosn !== form.csosn || current.cst !== form.cst) form.aliquotaIcms = "";
  if (current.cfop !== form.cfop || current.pisSituacaoTributaria !== form.pisSituacaoTributaria) form.pisAliquotaPorcentual = "";
  if (current.cfop !== form.cfop || current.cofinsSituacaoTributaria !== form.cofinsSituacaoTributaria) form.cofinsAliquotaPorcentual = "";
  return { form, issues: fiscalOutputIssues(form) };
}
