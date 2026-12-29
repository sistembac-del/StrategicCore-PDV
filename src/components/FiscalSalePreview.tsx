import { useState } from "react";
import { FlaskConical } from "lucide-react";
import type { FiscalRuleSimulation, SaleItemRecord, SaleRecord } from "../lib/coreflowRepository";
import { previewSaleItem, previewSaleTotals, ruleSnapshotComparison, saleBusinessDate } from "../lib/fiscalSalePreview";

const money = (value: number) => value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

function FiscalItemDetails({ item, preview }: { item: SaleItemRecord; preview: ReturnType<typeof previewSaleItem> }) {
  const [open, setOpen] = useState(preview.issues.length > 0);
  return <details className="fiscal-preview-details" open={open} onToggle={(event) => setOpen(event.currentTarget.open)}>
    <summary>Ver códigos e valores</summary>
    <dl className="fiscal-preview-detail-grid">
      <div><dt>Bruto</dt><dd>{money(preview.gross)}</dd></div>
      <div><dt>Desconto do item</dt><dd>{money(preview.itemDiscount)}</dd></div>
      <div><dt>Líquido</dt><dd>{money(preview.net)}</dd></div>
      <div><dt>NCM</dt><dd>{item.ncm || "-"}</dd></div>
      <div><dt>CEST</dt><dd>{item.cest || "-"}</dd></div>
      <div><dt>CFOP de saída</dt><dd>{item.cfop || "-"}</dd></div>
      <div><dt>Origem</dt><dd>{item.origem || "-"}</dd></div>
      <div><dt>{item.csosn ? "CSOSN" : "CST ICMS"}</dt><dd>{item.csosn || item.cst || "-"}</dd></div>
      <div><dt>Unidade fiscal</dt><dd>{item.unidadeComercialFiscal || "-"}</dd></div>
      <div><dt>CST PIS</dt><dd>{item.pisSituacaoTributaria || "-"}</dd></div>
      <div><dt>CST COFINS</dt><dd>{item.cofinsSituacaoTributaria || "-"}</dd></div>
    </dl>
  </details>;
}

export function FiscalSalePreview({ sale, companyUf, onSimulateRule }: {
  sale: SaleRecord;
  companyUf?: string;
  onSimulateRule?: (productId: string, date: string, destinationUf: string) => Promise<FiscalRuleSimulation>;
}) {
  const [simulations, setSimulations] = useState<Record<string, FiscalRuleSimulation>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const checks = sale.itens.map((item) => ({ item, preview: previewSaleItem(item) }));
  const pending = checks.filter(({ preview }) => preview.issues.length > 0).length;
  const totalsMatch = previewSaleTotals(sale);

  async function simulate() {
    if (!onSimulateRule || !companyUf || busy) return;
    setBusy(true);
    setError("");
    setSimulations({});
    try {
      const productIds = [...new Set(sale.itens.map((item) => item.produtoId).filter((id): id is string => Boolean(id)))];
      const date = saleBusinessDate(sale);
      const results = await Promise.all(productIds.map(async (id) => [id, await onSimulateRule(id, date, companyUf)] as const));
      setSimulations(Object.fromEntries(results));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível comparar as regras.");
    } finally {
      setBusy(false);
    }
  }

  return <section className="fiscal-sale-preview" aria-label="Prévia fiscal da venda">
    <div className="fiscal-preview-heading"><h3>Prévia fiscal</h3></div>
    <dl className="fiscal-preview-summary">
      <div><dt>Dados dos itens</dt><dd className={pending ? "fiscal-preview-warning" : ""}>{pending ? `${pending} com pendência` : `${checks.length} ${checks.length === 1 ? "informado" : "informados"}`}</dd></div>
      <div><dt>Valores</dt><dd className={totalsMatch ? "" : "fiscal-preview-warning"}>{totalsMatch ? "Conferem" : "Divergentes"}</dd></div>
      <div><dt>Impostos</dt><dd>Não calculados</dd></div>
    </dl>
    <p className="fiscal-preview-caution">Esta prévia confere dados e valores comerciais; não valida a tributação nem calcula ICMS, PIS ou COFINS.</p>
    {!totalsMatch && <p className="fiscal-feedback warning" role="status">Subtotal, desconto e total da venda não conferem com os itens.</p>}
    {onSimulateRule && companyUf && <div className="fiscal-preview-controls">
      <button type="button" className="secondary-button compact" disabled={busy || !sale.itens.some((item) => item.produtoId)} onClick={() => void simulate()}>
        <FlaskConical size={16} />{busy ? "Comparando..." : "Comparar com regra atual"}
      </button>
      <small>Usa a data da venda ({sale.data}) e a UF da empresa.</small>
    </div>}
    {error && <p className="fiscal-feedback danger" role="alert">{error}</p>}
    <div className="fiscal-preview-items">
      {checks.map(({ item, preview }) => {
        const simulation = onSimulateRule && item.produtoId ? simulations[item.produtoId] : undefined;
        const differences = simulation ? ruleSnapshotComparison(item, simulation) : [];
        return <div className="fiscal-preview-item" key={item.id}>
          <div className="fiscal-preview-item-heading">
            <strong>{item.descricao}</strong>
            <span className={preview.issues.length ? "fiscal-preview-warning" : ""}>{preview.issues.length ? `${preview.issues.length} ${preview.issues.length === 1 ? "pendência" : "pendências"}` : "Campos informados"}</span>
          </div>
          {preview.issues.length > 0 && <ul className="fiscal-preview-issues">{preview.issues.map((issue) => <li key={issue}>{issue}</li>)}</ul>}
          <FiscalItemDetails item={item} preview={preview} />
          {simulation && <div className="fiscal-preview-rule">
            {simulation.status === "REGRA" ? <>
              <strong>Regra atual: {simulation.nome} · v{simulation.versao}</strong>
              {simulation.fonte && <small>Fonte: {simulation.fonte}</small>}
              {differences.length ? <>
                <p className="fiscal-preview-warning">{differences.length} {differences.length === 1 ? "código diferente" : "códigos diferentes"} da venda</p>
                <table className="fiscal-preview-comparison"><thead><tr><th scope="col">Campo</th><th scope="col">Na venda</th><th scope="col">Na regra</th></tr></thead><tbody>
                  {differences.map(({ label, sale: saleValue, rule }) => <tr key={label}><th scope="row">{label}</th><td>{saleValue}</td><td>{rule}</td></tr>)}
                </tbody></table>
              </> : <p>Códigos comparados sem diferença.</p>}
            </> : <strong>{simulation.status === "SEM_PERFIL" ? "Produto sem perfil fiscal vinculado" : "Nenhuma regra aplicável à data da venda"}</strong>}
          </div>}
        </div>;
      })}
    </div>
    {onSimulateRule && Object.keys(simulations).length > 0 && <p className="fiscal-preview-caution">A comparação consulta a configuração atual do produto. Não altera a venda nem a emissão.</p>}
  </section>;
}
