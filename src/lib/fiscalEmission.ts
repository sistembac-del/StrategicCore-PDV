import type { FiscalApiStatus, FiscalSettings, SaleRecord } from "./coreflowRepository";
import type { FiscalStatus } from "../types";
import { fiscalOutputIssues, needsFederalCalculation, saleItemFiscalForm } from "./fiscalOutput";

export interface FiscalEmissionResult {
  status: FiscalStatus;
  numero?: string;
  chave?: string;
  protocolo?: string;
  motivo?: string;
}

export function canIssueSale(sale: SaleRecord) {
  const eligible = (status: FiscalStatus) => status === "NAO_EMITIDA" || status === "REJEITADA";
  return sale.statusVenda === "FINALIZADA" && eligible(sale.statusFiscal) &&
    (!sale.documentoStatus || eligible(sale.documentoStatus)) && !sale.documentoChave;
}

export function fiscalSetupIssues(settings: FiscalSettings | null, api: FiscalApiStatus | null) {
  const issues: string[] = [];
  if (!settings?.ativo) issues.push("Configuração fiscal ativa pendente.");
  if (api?.provider === "focus") {
    if (settings?.ambiente !== "homologacao") issues.push("A emissão pela Focus está liberada apenas em homologação.");
    if (!api.vaultReady) issues.push("Cofre fiscal do backend pendente.");
  } else {
    if (!settings?.certificadoConfigurado) issues.push("Certificado digital A1 pendente.");
    if (!settings?.cscConfigurado) issues.push("CSC/token NFC-e pendente.");
  }
  if (!api) issues.push("Não foi possível verificar a conexão fiscal. Atualize os dados.");
  else if (!api.configured) issues.push("Integração com a API fiscal ainda não configurada.");
  else if (api.healthCheckConfigured && api.healthCheckOk === false) issues.push("A API fiscal está indisponível.");
  return issues;
}

export function saleFiscalIssues(sale: SaleRecord) {
  const issues: string[] = [];
  if (!canIssueSale(sale)) issues.push("Esta venda não está disponível para emissão. Consulte o histórico fiscal.");
  if (!sale.itens.length) issues.push("Venda sem itens.");
  if (!Number.isFinite(sale.total) || sale.total <= 0) issues.push("O valor total da venda deve ser maior que zero.");
  for (const item of sale.itens) {
    const form = saleItemFiscalForm(item);
    const missing = fiscalOutputIssues(form);
    if (missing.length) issues.push(`${item.descricao}: dados fiscais da venda incompletos (${missing.join(", ")}).`);
    if (needsFederalCalculation(form)) issues.push(`${item.descricao}: cálculo de base e valor de PIS/COFINS ainda não habilitado para este CST.`);
  }
  return issues;
}

export function emissionMessage(result: FiscalEmissionResult) {
  switch (result.status) {
    case "AUTORIZADA": return `NFC-e autorizada${result.numero ? ` nº ${result.numero}` : ""}. XML e DANFE disponíveis no histórico fiscal quando retornados pela API.`;
    case "REJEITADA": return `NFC-e rejeitada: ${result.motivo || "consulte o motivo no histórico fiscal."}`;
    case "CONTINGENCIA": return "NFC-e em contingência. A autorização ainda está pendente; consulte o histórico fiscal.";
    case "ENVIANDO": return "NFC-e em processamento. Consulte o status no histórico fiscal antes de tentar novamente.";
    case "CANCELADA": return "Esta NFC-e está cancelada. Consulte o histórico fiscal.";
    default: return "NFC-e ainda não emitida. Consulte o histórico fiscal antes de tentar novamente.";
  }
}
