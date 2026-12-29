import { useMemo, useRef, useState, type ReactNode } from "react";
import { AlertTriangle, CheckCircle2, FilePlus2, History, Pencil, RefreshCcw, Search, Send, Settings, ShoppingCart } from "lucide-react";
import type { FiscalApiStatus, FiscalRuleSimulation, FiscalSettings, SaleItemRecord, SaleRecord } from "../lib/coreflowRepository";
import { canIssueSale, emissionMessage, fiscalSetupIssues, saleFiscalIssues, type FiscalEmissionResult } from "../lib/fiscalEmission";
import type { FiscalOutputForm } from "../lib/fiscalOutput";
import type { FiscalDocument } from "../types";
import { SaleFiscalCorrection } from "./SaleFiscalCorrection";
import { FiscalSalePreview } from "./FiscalSalePreview";

interface Props {
  sales: SaleRecord[];
  documents: FiscalDocument[];
  settings: FiscalSettings | null;
  apiStatus: FiscalApiStatus | null;
  canIssue: boolean;
  canConfigure: boolean;
  companyUf?: string;
  onSimulateRule?: (productId: string, date: string, destinationUf: string) => Promise<FiscalRuleSimulation>;
  canCorrect: boolean;
  blockReason: string;
  refreshing: boolean;
  onRefresh: () => Promise<void>;
  onConfigure: () => void;
  onNewSale: () => void;
  onEmit: (sale: SaleRecord) => Promise<FiscalEmissionResult>;
  onCorrectItem: (sale: SaleRecord, item: SaleItemRecord, form: FiscalOutputForm, reason: string) => Promise<void>;
  renderHistory: (onRetry: (saleId: string) => void) => ReactNode;
}

const money = (value: number) => value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export function FiscalEmissionModule(props: Props) {
  const [tab, setTab] = useState<"emitir" | "historico">("emitir");
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<FiscalEmissionResult | null>(null);
  const [error, setError] = useState("");
  const [correctionItemId, setCorrectionItemId] = useState("");
  const inFlight = useRef(false);
  const setupIssues = fiscalSetupIssues(props.settings, props.apiStatus);
  const eligibleSales = useMemo(() => props.sales.filter((sale) =>
    canIssueSale(sale) && !props.documents.some((doc) => doc.venda === sale.id && !["NAO_EMITIDA", "REJEITADA"].includes(doc.status))
  ), [props.sales, props.documents]);
  const sales = eligibleSales.filter((sale) => {
    const term = query.trim().toLocaleLowerCase("pt-BR");
    return !term || [sale.numero, sale.id, sale.clienteCpf ?? "", ...sale.itens.map((item) => `${item.codigo} ${item.descricao}`)]
      .some((value) => value.toLocaleLowerCase("pt-BR").includes(term));
  });
  const selected = props.sales.find((sale) => sale.id === selectedId);
  const issues = selected ? saleFiscalIssues(selected) : [];
  const canSubmit = props.canIssue && !props.blockReason && !setupIssues.length && !issues.length &&
    Boolean(selected && eligibleSales.some((sale) => sale.id === selected.id)) && !busy && !props.refreshing && !result;

  function selectSale(id: string) {
    if (inFlight.current) return;
    setSelectedId(id);
    setError("");
    setResult(null);
    setCorrectionItemId("");
  }

  async function submit() {
    if (!selected || !canSubmit || inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError("");
    try {
      setResult(await props.onEmit(selected));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível concluir a emissão. Consulte o histórico antes de tentar novamente.");
    } finally {
      setBusy(false);
      inFlight.current = false;
    }
  }

  return (
    <section className="fiscal-workspace" aria-label="Emissão de notas fiscais">
      <div className="fiscal-heading">
        <div><h2>NFC-e <span>Modelo 65</span></h2><p>Nota fiscal de consumidor eletrônica</p></div>
        <div className="fiscal-toolbar">
          <span className={`badge ${props.settings?.ambiente === "producao" ? "info" : "warning"}`}>
            {props.settings ? props.settings.ambiente === "producao" ? "Produção" : "Homologação · sem valor fiscal" : "Ambiente não configurado"}
          </span>
          <button className="secondary-button compact" onClick={() => void props.onRefresh()} disabled={busy || props.refreshing}>
            <RefreshCcw size={16} />{props.refreshing ? "Atualizando…" : "Atualizar"}
          </button>
        </div>
      </div>

      <div className="fiscal-tabs" aria-label="Área fiscal">
        <button className={tab === "emitir" ? "active" : ""} aria-pressed={tab === "emitir"} onClick={() => setTab("emitir")}><FilePlus2 size={18} />Emitir nota fiscal</button>
        <button className={tab === "historico" ? "active" : ""} aria-pressed={tab === "historico"} disabled={busy} onClick={() => setTab("historico")}><History size={18} />Histórico de NFC-e</button>
      </div>

      {tab === "historico" ? props.renderHistory((saleId) => {
        selectSale(saleId);
        setQuery("");
        setTab("emitir");
        if (!props.sales.some((sale) => sale.id === saleId)) setError("Esta venda não está entre as vendas recentes carregadas.");
      }) : <>
        {setupIssues.length > 0 && <div className="fiscal-notice" role="status">
          <AlertTriangle size={20} />
          <div><strong>Emissão aguardando configuração</strong><ul>{setupIssues.map((issue) => <li key={issue}>{issue}</li>)}</ul>
            {!props.canConfigure && <p>Solicite a configuração ao administrador da empresa.</p>}
          </div>
          {props.canConfigure && <button className="secondary-button compact" onClick={props.onConfigure}><Settings size={16} />Configurações fiscais</button>}
        </div>}
        {props.blockReason && <p className="fiscal-feedback warning" role="status">{props.blockReason}</p>}
        {!props.canIssue && <p className="fiscal-feedback warning">Seu cargo permite consultar notas, mas não emitir.</p>}
        <div className="fiscal-emission-layout">
          <section className="fiscal-sale-picker" aria-labelledby="fiscal-sales-title">
            <header><h3 id="fiscal-sales-title">Vendas recentes disponíveis</h3><span className="badge muted">{sales.length}</span></header>
            <label className="fiscal-search"><span>Buscar venda</span><div><Search size={17} /><input type="search" placeholder="Número, CPF ou produto" value={query} disabled={busy} onChange={(event) => setQuery(event.target.value)} /></div></label>
            <div className="fiscal-sale-list">
              {sales.map((sale) => <button key={sale.id} className={`fiscal-sale-option ${selectedId === sale.id ? "selected" : ""}`} aria-pressed={selectedId === sale.id} disabled={busy} onClick={() => selectSale(sale.id)}>
                <span><strong>Venda {sale.numero}</strong><small>{sale.data}</small><small>{sale.clienteCpf ? `CPF ${sale.clienteCpf}` : "Consumidor não identificado"}</small></span>
                <span><strong>{money(sale.total)}</strong><small>{sale.statusFiscal === "REJEITADA" || sale.documentoStatus === "REJEITADA" ? "Rejeitada" : "Não emitida"}</small></span>
              </button>)}
              {!sales.length && <div className="fiscal-empty"><FilePlus2 size={28} /><h3>{query ? "Nenhuma venda encontrada" : "Nenhuma venda pendente"}</h3>
                {props.canIssue && !query && <button className="secondary-button compact" onClick={props.onNewSale}><ShoppingCart size={16} />Nova venda</button>}
              </div>}
            </div>
          </section>
          <section className="fiscal-sale-review" aria-labelledby="fiscal-review-title" aria-busy={busy}>
            <h3 id="fiscal-review-title">Revisão da nota</h3>
            {error && <p className="fiscal-feedback danger" role="alert">{error}</p>}
            {selected ? <>
              <dl className="fiscal-sale-meta"><div><dt>Venda</dt><dd>{selected.numero}</dd></div><div><dt>Pagamento</dt><dd>{selected.formaPagamento}</dd></div><div><dt>Consumidor</dt><dd>{selected.clienteCpf || "Não identificado"}</dd></div><div><dt>Série</dt><dd>{props.settings?.serieNfce || "Não configurada"}</dd></div></dl>
              <div className="fiscal-review-items">{selected.itens.map((item) => <div key={item.id}>
                <span><strong>{item.descricao}</strong><small>{item.quantidade} × {money(item.valorUnitario)} · NCM {item.ncm || "pendente"} · CFOP {item.cfop || "pendente"}</small></span><strong>{money(item.total)}</strong>
                {props.canCorrect && canIssueSale(selected) && !selected.documentoChave && <button type="button" className="secondary-button compact" disabled={busy || props.refreshing} onClick={() => setCorrectionItemId(item.id)}><Pencil size={15} />Corrigir dados fiscais</button>}
              </div>)}</div>
              <div className="totals"><span>Subtotal<strong>{money(selected.subtotal)}</strong></span><span>Desconto<strong>{money(selected.descontoTotal)}</strong></span><span className="grand-total">Total da nota<strong>{money(selected.total)}</strong></span></div>
              <FiscalSalePreview
                key={`${selected.id}-${selected.itens.map((item) => `${item.id}:${item.revisaoFiscal ?? 0}`).join("|")}`}
                sale={selected}
                companyUf={props.companyUf}
                onSimulateRule={props.canConfigure ? props.onSimulateRule : undefined}
              />
              {!result && issues.length > 0 && <div className="fiscal-feedback warning"><ul>{issues.map((issue) => <li key={issue}>{issue}</li>)}</ul></div>}
              {result && <div className={`fiscal-feedback ${result.status === "AUTORIZADA" ? "success" : result.status === "REJEITADA" ? "danger" : "warning"}`} role="status">
                {result.status === "AUTORIZADA" && <CheckCircle2 size={20} />}<p>{emissionMessage(result)}</p>
                {result.protocolo && <p>Protocolo: {result.protocolo}</p>}{result.chave && <p className="mono">Chave: {result.chave}</p>}
                <button className="secondary-button compact" onClick={() => setTab("historico")}><History size={16} />Ver no histórico</button>
              </div>}
              {!result && <button className="primary-button full" disabled={!canSubmit} onClick={() => void submit()}><Send size={17} />{busy ? "Enviando nota…" : props.settings?.ambiente === "homologacao" ? "Emitir NFC-e em homologação" : "Emitir NFC-e"}</button>}
            </> : <div className="fiscal-empty"><FilePlus2 size={32} /><h3>Selecione uma venda</h3><p>Nenhuma venda selecionada para emissão.</p></div>}
          </section>
        </div>
      </>}
      {selected && correctionItemId && selected.itens.find((item) => item.id === correctionItemId) && <SaleFiscalCorrection
        key={`${correctionItemId}-${selected.itens.find((item) => item.id === correctionItemId)?.revisaoFiscal ?? 0}`}
        item={selected.itens.find((item) => item.id === correctionItemId)!}
        onClose={() => setCorrectionItemId("")}
        onSave={(form, reason) => props.onCorrectItem(selected, selected.itens.find((item) => item.id === correctionItemId)!, form, reason)}
      />}
    </section>
  );
}
