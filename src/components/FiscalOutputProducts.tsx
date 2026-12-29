import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, Search } from "lucide-react";
import type { Product } from "../types";
import { fiscalOutputForm, fiscalOutputIssues, needsFederalCalculation, type FiscalOutputForm } from "../lib/fiscalOutput";
import { ProductFiscalFields } from "./ProductFiscalFields";

function issueLocation(issue: string) {
  if (issue.includes("PIS") || issue.includes("COFINS")) return { id: "fiscal-pis-cofins", label: "PIS e COFINS" };
  if (issue.startsWith("Unidade") || issue.startsWith("Alíquota ICMS")) return { id: "fiscal-unit-icms", label: "Unidade e ICMS" };
  return { id: "fiscal-classification", label: "Dados fiscais do produto" };
}

export function FiscalOutputProducts({ products, canManage, licenseMessage, onSave }: {
  products: Product[];
  canManage: boolean;
  licenseMessage: string;
  onSave: (productId: string, form: FiscalOutputForm) => Promise<boolean>;
}) {
  const [query, setQuery] = useState("");
  const [onlyPending, setOnlyPending] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [form, setForm] = useState<FiscalOutputForm | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState("");
  const editorRef = useRef<HTMLDivElement>(null);
  const selected = products.find((product) => product.id === selectedId);
  const filtered = useMemo(() => products.filter((product) => {
    const matches = `${product.codigo} ${product.codigoBarras} ${product.descricao}`.toLowerCase().includes(query.trim().toLowerCase());
    return matches && (!onlyPending || fiscalOutputIssues(fiscalOutputForm(product)).length > 0);
  }), [products, query, onlyPending]);

  useEffect(() => {
    setForm(selected ? fiscalOutputForm(selected) : null);
  }, [selected]);

  const issues = form ? fiscalOutputIssues(form) : [];
  const pending = products.filter((product) => fiscalOutputIssues(fiscalOutputForm(product)).length > 0).length;
  function updateForm(patch: Partial<FiscalOutputForm>) {
    setSaveMessage("");
    setForm((current) => current ? { ...current, ...patch } : null);
  }

  return <div className="fiscal-output-layout">
    <div className="fiscal-output-list">
      <div className="fiscal-output-heading">
        <div><h2>Dados fiscais dos produtos</h2><span>{pending} com dados pendentes · {products.length} no total</span></div>
      </div>
      <label className="fiscal-output-search"><Search size={17} /><input aria-label="Buscar produto para tributação de saída" placeholder="Buscar produto, código ou barras" value={query} onChange={(event) => setQuery(event.target.value)} /></label>
      <div className="fiscal-output-filter" role="group" aria-label="Filtrar produtos por situação">
        <button type="button" aria-pressed={!onlyPending} className={!onlyPending ? "active" : ""} onClick={() => setOnlyPending(false)}>Todos</button>
        <button type="button" aria-pressed={onlyPending} className={onlyPending ? "active" : ""} onClick={() => setOnlyPending(true)}>Com pendências</button>
      </div>
      <div className="fiscal-output-results">
        {filtered.map((product) => {
          const gaps = fiscalOutputIssues(fiscalOutputForm(product));
          return <button key={product.id} type="button" className={`fiscal-output-option ${selectedId === product.id ? "selected" : ""}`} onClick={() => {
            setSelectedId(product.id); setSaveMessage("");
            if (window.matchMedia("(max-width: 850px)").matches) requestAnimationFrame(() => editorRef.current?.scrollIntoView({ block: "start", behavior: "smooth" }));
          }}>
            <span><strong>{product.descricao}</strong><small>{product.codigo} · NCM {product.ncm || "-"}</small>
              {gaps.length > 0 && <small className="fiscal-output-gaps">Falta revisar: {gaps.slice(0, 2).join("; ")}{gaps.length > 2 ? `; mais ${gaps.length - 2}` : ""}</small>}
            </span>
            <span className={`badge ${gaps.length ? "warning" : "muted"}`}>{gaps.length ? "Pendente" : "Preenchido"}</span>
          </button>;
        })}
        {!filtered.length && <p className="hint">{onlyPending && !query ? "Nenhum produto com dados pendentes." : "Nenhum produto encontrado."}</p>}
      </div>
    </div>
    <div className="fiscal-output-editor" ref={editorRef}>
      {!selected || !form ? <div className="fiscal-empty"><h3>Selecione um produto</h3><p>Os dados fiscais são definidos por produto.</p></div> : <>
        <div className="fiscal-output-heading"><div><h2>{selected.descricao}</h2><span>{issues.length ? `${issues.length} ${issues.length === 1 ? "campo a revisar" : "campos a revisar"}` : "Campos obrigatórios preenchidos · revisão fiscal pendente"}</span></div></div>
        {licenseMessage && <p className="fiscal-feedback warning">{licenseMessage}</p>}
        {!canManage && !licenseMessage && <p className="fiscal-feedback warning">Somente admin com permissão fiscal ou contador autorizado pode salvar a tributação.</p>}
        <p className="fiscal-output-context">Estes dados serão copiados para novas vendas. Vendas já registradas não mudam.</p>
        <section className="fiscal-output-review" aria-label="Revisão fiscal deste produto">
          <h3>Para revisão do contador</h3>
          {issues.length ? <ul>{issues.map((issue) => {
            const location = issueLocation(issue);
            return <li key={issue}><button type="button" onClick={() => document.getElementById(location.id)?.scrollIntoView({ behavior: "smooth", block: "start" })}>
              <span><strong>{issue}</strong><small>{location.label}</small></span><ArrowDown size={16} aria-hidden="true" />
            </button></li>;
          })}</ul> : <p>Campos obrigatórios informados. O contador ainda deve conferir os códigos, as alíquotas e a aplicação do CEST.</p>}
          {form && needsFederalCalculation(form) && <p className="fiscal-output-blocked">O CST de PIS/COFINS informado exige cálculo ainda não habilitado. A emissão permanece bloqueada mesmo depois de salvar.</p>}
        </section>
        <form className="fiscal-output-form" onSubmit={async (event) => {
          event.preventDefault();
          if (!canManage || issues.length || saving) return;
          setSaving(true);
          setSaveMessage("");
          try { setSaveMessage(await onSave(selected.id, form) ? "Dados fiscais salvos para as próximas vendas." : "Não foi possível salvar. Confira o aviso exibido pelo sistema."); }
          finally { setSaving(false); }
        }}>
          <fieldset className="fiscal-output-lock" disabled={!canManage}>
          <div id="fiscal-classification"><ProductFiscalFields value={form} autoOpenCest={false} onChange={updateForm} /></div>
          <div className="fiscal-output-fields" id="fiscal-unit-icms">
            <label>Unidade comercial fiscal<input required maxLength={6} value={form.unidadeComercialFiscal} onChange={(event) => updateForm({ unidadeComercialFiscal: event.target.value.toUpperCase() })} /></label>
            <label>Alíquota ICMS (%)<input type="number" min="0" max="100" step="0.01" value={form.aliquotaIcms} onChange={(event) => updateForm({ aliquotaIcms: event.target.value })} /></label>
          </div>
          <fieldset className="fiscal-output-federal" id="fiscal-pis-cofins"><legend>PIS e COFINS</legend>
            <div className="fiscal-output-fields">
              <label>CST PIS<input required inputMode="numeric" maxLength={2} value={form.pisSituacaoTributaria} onChange={(event) => updateForm({ pisSituacaoTributaria: event.target.value.replace(/\D/g, "").slice(0, 2) })} /></label>
              <label>Alíquota PIS (%)<input type="number" min="0" max="100" step="0.0001" value={form.pisAliquotaPorcentual} onChange={(event) => updateForm({ pisAliquotaPorcentual: event.target.value })} /></label>
              <label>CST COFINS<input required inputMode="numeric" maxLength={2} value={form.cofinsSituacaoTributaria} onChange={(event) => updateForm({ cofinsSituacaoTributaria: event.target.value.replace(/\D/g, "").slice(0, 2) })} /></label>
              <label>Alíquota COFINS (%)<input type="number" min="0" max="100" step="0.0001" value={form.cofinsAliquotaPorcentual} onChange={(event) => updateForm({ cofinsAliquotaPorcentual: event.target.value })} /></label>
            </div>
          </fieldset>
          <label>Observação fiscal de saída<textarea rows={2} maxLength={500} value={form.fiscalSaidaObservacao} onChange={(event) => updateForm({ fiscalSaidaObservacao: event.target.value })} /></label>
          {saveMessage && <p className={`fiscal-feedback ${saveMessage.startsWith("Dados") ? "success" : "warning"}`} role="status">{saveMessage}</p>}
          <button className="primary-button" type="submit" disabled={!canManage || saving || issues.length > 0}>{saving ? "Salvando..." : "Salvar tributação de saída"}</button>
          </fieldset>
        </form>
      </>}
    </div>
  </div>;
}
