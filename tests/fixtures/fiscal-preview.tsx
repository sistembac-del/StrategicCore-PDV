import React, { useState } from "react";
import { createRoot } from "react-dom/client";
import { FiscalEmissionModule } from "../../src/components/FiscalEmissionModule";
import type { SaleRecord, FiscalSettings, FiscalApiStatus } from "../../src/lib/coreflowRepository";
import "../../src/styles/coreflow.css";

// Local UI fixture only: no authentication, database access or fiscal request.
const sales: SaleRecord[] = [
  { id: "test-sale-1", numero: "TESTE001", data: "24/09/2026 14:30", createdAt: "2026-09-24", usuarioId: "test-user", clienteCpf: "000.000.000-00", subtotal: 258, descontoTotal: 10, total: 248, formaPagamento: "Pix", statusVenda: "FINALIZADA", statusFiscal: "NAO_EMITIDA", estoqueBaixado: true, itens: [{ id: "test-item", produtoId: "test-product-1", codigo: "001", descricao: "Conjunto short poliamida gramatura 350 azul", quantidade: 2, valorUnitario: 129, desconto: 0, total: 258, ncm: "61091000", cfop: "5102", origem: "0", csosn: "102", unidadeComercialFiscal: "UN", pisSituacaoTributaria: "49", cofinsSituacaoTributaria: "49" }] },
  { id: "test-sale-2", numero: "TESTE002", data: "24/09/2026 12:10", createdAt: "2026-09-24", usuarioId: "test-user", subtotal: 65, descontoTotal: 0, total: 65, formaPagamento: "Dinheiro", statusVenda: "FINALIZADA", statusFiscal: "REJEITADA", estoqueBaixado: true, itens: [{ id: "test-item-2", codigo: "002", descricao: "Camiseta", quantidade: 1, valorUnitario: 65, desconto: 0, total: 65 }] }
];
const settings: FiscalSettings = { empresaId: "test-company", ambiente: "homologacao", serieNfce: "1", proximoNumeroNfce: 1, certificadoConfigurado: true, cscConfigurado: true, ativo: true };
const apiStatus: FiscalApiStatus = { provider: "fixture", configured: true, baseUrlConfigured: true, apiKeyConfigured: true, authHeader: "", endpoints: { emitir: "", consultar: "", cancelar: "" }, timeoutMs: 30000, healthCheckConfigured: false };

function Preview() {
  const [previewSales, setPreviewSales] = useState(sales);
  const [ready, setReady] = useState(false);
  const [reader, setReader] = useState(false);
  const [count, setCount] = useState(0);
  const [corrections, setCorrections] = useState(0);
  return <main style={{ maxWidth: 1280, margin: "0 auto", padding: 20 }}>
    <div style={{ display: "flex", flexWrap: "wrap", gap: 16, marginBottom: 24 }}>
      <strong>Teste visual local · sem emissão real</strong>
      <label><input type="checkbox" checked={ready} onChange={(event) => setReady(event.target.checked)} />Configuração de teste completa</label>
      <label><input type="checkbox" checked={reader} onChange={(event) => setReader(event.target.checked)} />Somente leitura</label>
      <span>Chamadas simuladas: {count}</span>
      <span aria-label="Correções simuladas">{corrections}</span>
    </div>
    <FiscalEmissionModule sales={previewSales} documents={[]} settings={ready ? settings : null} apiStatus={ready ? apiStatus : null} canIssue={!reader} canConfigure={!reader} canCorrect={!reader} companyUf="MA" onSimulateRule={async () => ({ status: "REGRA", regra_id: "test-rule", nome: "Varejo teste", versao: 2, resultado: { ncm: "61091000", cfop: "5101", origem: "0", csosn: "102", pis_cst: "49", cofins_cst: "49" }, fonte: "Cenário sintético", trace: [{ id: "test-rule", versao: 2, prioridade: 10 }], somente_simulacao: true })} blockReason="" refreshing={false} onRefresh={async () => {}} onConfigure={() => alert("Configurações fiscais")} onNewSale={() => alert("PDV")} onEmit={async () => { setCount((value) => value + 1); await new Promise((resolve) => setTimeout(resolve, 1000)); return { status: "REJEITADA", motivo: "Resposta simulada exclusivamente para teste visual." }; }} onCorrectItem={async (sale, item, form) => {
      setPreviewSales((current) => current.map((record) => record.id === sale.id ? { ...record, itens: record.itens.map((entry) => entry.id === item.id ? {
        ...entry, ncm: form.ncm, cest: form.cest, cfop: form.cfop, origem: form.origem, csosn: form.csosn,
        cst: form.cst, unidadeComercialFiscal: form.unidadeComercialFiscal, pisSituacaoTributaria: form.pisSituacaoTributaria,
        cofinsSituacaoTributaria: form.cofinsSituacaoTributaria, revisaoFiscal: (entry.revisaoFiscal ?? 0) + 1
      } : entry) } : record));
      setCorrections((value) => value + 1);
    }} renderHistory={() => <p>Nenhuma NFC-e real neste teste visual.</p>} />
  </main>;
}
createRoot(document.getElementById("root")!).render(<Preview />);
