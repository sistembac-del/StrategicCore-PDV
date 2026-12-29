import { describe, expect, it } from "vitest";
import type { FiscalApiStatus, FiscalSettings, SaleRecord } from "./coreflowRepository";
import { canIssueSale, emissionMessage, fiscalSetupIssues, saleFiscalIssues } from "./fiscalEmission";

const sale: SaleRecord = {
  id: "sale-a", numero: "ABC123", data: "24/09/2026", createdAt: "2026-09-24T12:00:00Z",
  usuarioId: "operator-a", subtotal: 100, descontoTotal: 0, total: 100, formaPagamento: "Pix",
  statusVenda: "FINALIZADA", statusFiscal: "NAO_EMITIDA", estoqueBaixado: true,
  itens: [{ id: "item-a", codigo: "1", descricao: "Produto", quantidade: 1, valorUnitario: 100, desconto: 0, total: 100, ncm: "61091000", cfop: "5102", origem: "0", unidadeComercialFiscal: "UN", csosn: "102", pisSituacaoTributaria: "49", cofinsSituacaoTributaria: "49" }]
};
const settings: FiscalSettings = { empresaId: "company-a", ambiente: "homologacao", serieNfce: "1", proximoNumeroNfce: 1, certificadoConfigurado: true, certificadoEnviado: true, cscConfigurado: true, ativo: true };
const api: FiscalApiStatus = { provider: "test", configured: true, baseUrlConfigured: true, apiKeyConfigured: true, authHeader: "Authorization", endpoints: { emitir: "", consultar: "", cancelar: "" }, timeoutMs: 30000, healthCheckConfigured: false };

describe("fiscal emission eligibility", () => {
  it("accepts a completed sale without an invoice and a rejected invoice", () => {
    expect(canIssueSale(sale)).toBe(true);
    expect(canIssueSale({ ...sale, statusFiscal: "REJEITADA", documentoStatus: "REJEITADA" })).toBe(true);
    expect(saleFiscalIssues(sale)).toEqual([]);
  });
  it.each(["AUTORIZADA", "ENVIANDO", "CONTINGENCIA", "CANCELADA"] as const)("blocks %s even when the sale status is stale", (status) => {
    expect(canIssueSale({ ...sale, statusFiscal: status })).toBe(false);
    expect(canIssueSale({ ...sale, documentoStatus: status })).toBe(false);
  });
  it("blocks a rejected document with a fiscal key and taxable federal codes without a calculator", () => {
    expect(canIssueSale({ ...sale, statusFiscal: "REJEITADA", documentoStatus: "REJEITADA", documentoChave: "1".repeat(44) })).toBe(false);
    expect(saleFiscalIssues({ ...sale, itens: [{ ...sale.itens[0], pisSituacaoTributaria: "01" }] }).join()).toContain("cálculo de base");
  });
  it.each(["ABERTA", "CANCELADA"])("blocks a %s sale", (statusVenda) => {
    expect(canIssueSale({ ...sale, statusVenda })).toBe(false);
  });
  it("blocks missing fiscal snapshots and empty sales", () => {
    expect(saleFiscalIssues({ ...sale, itens: [{ ...sale.itens[0], ncm: " " }] }).join()).toContain("dados fiscais");
    expect(saleFiscalIssues({ ...sale, itens: [{ ...sale.itens[0], pisSituacaoTributaria: undefined }] }).join()).toContain("CST do PIS");
    expect(saleFiscalIssues({ ...sale, itens: [] })).toContain("Venda sem itens.");
    expect(saleFiscalIssues({ ...sale, total: 0 }).length).toBeGreaterThan(0);
  });
  it("does not treat unverified, unconfigured or unavailable providers as ready", () => {
    expect(fiscalSetupIssues(settings, api)).toEqual([]);
    expect(fiscalSetupIssues(settings, null).length).toBeGreaterThan(0);
    expect(fiscalSetupIssues(settings, { ...api, configured: false }).length).toBeGreaterThan(0);
    expect(fiscalSetupIssues(settings, { ...api, healthCheckConfigured: true, healthCheckOk: false }).length).toBeGreaterThan(0);
    expect(fiscalSetupIssues(null, api).length).toBe(3);
  });
  it("uses Focus company credentials without requiring A1 and CSC in CoreFlow", () => {
    const focus = { ...api, provider: "focus", vaultReady: true };
    const external = { ...settings, certificadoConfigurado: false, cscConfigurado: false };
    expect(fiscalSetupIssues(external, focus)).toEqual([]);
    expect(fiscalSetupIssues({ ...external, ambiente: "producao" }, focus)).toContain("A emissão pela Focus está liberada apenas em homologação.");
    expect(fiscalSetupIssues(external, { ...focus, configured: false }).length).toBeGreaterThan(0);
  });
  it("does not announce authorization for rejection or contingency", () => {
    expect(emissionMessage({ status: "REJEITADA", motivo: "NCM inválido" })).toContain("NCM inválido");
    expect(emissionMessage({ status: "CONTINGENCIA" })).toContain("pendente");
    expect(emissionMessage({ status: "ENVIANDO" })).toContain("processamento");
  });
});
