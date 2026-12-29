import { useMemo, useState } from "react";
import { Check, Link2, Search } from "lucide-react";
import type { Product } from "../types";
import { fiscalOutputForm, fiscalOutputFromRule, needsFederalCalculation, type FiscalOutputForm } from "../lib/fiscalOutput";
import {
  applyFiscalOutputRuleBatch, assignFiscalOutputProfileBatch, simulateFiscalOutputRule,
  type FiscalOutputRule, type FiscalBatchProductVersion
} from "../lib/coreflowRepository";

const fields: Array<[string, keyof FiscalOutputForm]> = [
  ["CFOP", "cfop"], ["Origem", "origem"], ["CSOSN", "csosn"], ["CST ICMS", "cst"],
  ["Alíquota ICMS (%)", "aliquotaIcms"], ["CST PIS", "pisSituacaoTributaria"],
  ["Alíquota PIS (%)", "pisAliquotaPorcentual"], ["CST COFINS", "cofinsSituacaoTributaria"],
  ["Alíquota COFINS (%)", "cofinsAliquotaPorcentual"]
];

interface ReviewRow {
  product: Product;
  version: string;
  changes: Array<[string, string, string]>;
  issues: string[];
}

export function FiscalBatchReview({ empresaId, profileId, rules, products, companyUf, canManage, onChanged }: {
  empresaId: string;
  profileId: string;
  rules: FiscalOutputRule[];
  products: Product[];
  companyUf?: string;
  canManage: boolean;
  onChanged: () => Promise<unknown>;
}) {
  const [ncm, setNcm] = useState("");
  const [search, setSearch] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [ruleId, setRuleId] = useState("");
  const [reference, setReference] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [review, setReview] = useState<ReviewRow[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const ncms = useMemo(() => [...new Set(products.filter((p) => p.perfilFiscalSaidaId === profileId || !p.perfilFiscalSaidaId)
    .map((p) => p.ncm).filter((value) => /^\d{8}$/.test(value)))].sort(), [products, profileId]);
  const eligibleProducts = useMemo(() => products.filter((p) => p.ncm === ncm
    && (p.perfilFiscalSaidaId === profileId || !p.perfilFiscalSaidaId)
    && `${p.codigo} ${p.codigoBarras} ${p.descricao}`.toLocaleLowerCase("pt-BR").includes(search.toLocaleLowerCase("pt-BR"))),
  [products, profileId, ncm, search]);
  const activeRules = rules.filter((r) => r.perfil_id === profileId && r.status === "ativa" && r.resultado.ncm === ncm);
  const selectedRule = activeRules.find((r) => r.id === ruleId);
  const selectedProducts = selectedIds.map((id) => products.find((p) => p.id === id)).filter((p): p is Product => Boolean(p));
  const unlinked = selectedProducts.filter((p) => !p.perfilFiscalSaidaId);
  const stale = Boolean(review?.some((row) => products.find((p) => p.id === row.product.id)?.updatedAt !== row.version));
  const blocked = review?.filter((row) => row.issues.length > 0).length ?? 0;
  const changed = review?.filter((row) => row.issues.length === 0 && row.changes.length > 0) ?? [];
  const canApply = canManage && !busy && !stale && review && blocked === 0 && changed.length > 0
    && selectedRule && reference.trim().length >= 3 && confirmed;

  function resetReview() { setReview(null); setConfirmed(false); setError(""); setNotice(""); }
  function versions(items: Product[]): FiscalBatchProductVersion[] {
    if (items.some((p) => !p.updatedAt)) throw new Error("Atualize a lista de produtos antes de continuar.");
    return items.map((p) => ({ id: p.id, updated_at: p.updatedAt! }));
  }
  function toggle(id: string) {
    resetReview();
    setSelectedIds((current) => current.includes(id) ? current.filter((value) => value !== id)
      : current.length < 50 ? [...current, id] : current);
  }

  async function linkUnlinked() {
    if (!canManage || !profileId || !unlinked.length) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const count = await assignFiscalOutputProfileBatch(empresaId, profileId, versions(unlinked));
      resetReview(); setNotice(`${count} produto(s) vinculado(s) ao perfil. Revise a regra antes de aplicar os códigos.`);
      try { await onChanged(); } catch { setNotice(`${count} produto(s) vinculado(s). Atualize a página para conferir os dados.`); }
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Falha ao vincular o lote."); }
    finally { setBusy(false); }
  }

  async function reviewBatch() {
    if (!canManage || !selectedRule || !selectedProducts.length || !companyUf || unlinked.length) return;
    setBusy(true); setError(""); setNotice(""); setReview(null); setConfirmed(false);
    try {
      versions(selectedProducts);
      const rows = await Promise.all(selectedProducts.map(async (product): Promise<ReviewRow> => {
        const simulation = await simulateFiscalOutputRule(empresaId, product.id, new Date().toLocaleDateString("en-CA"), companyUf);
        const issues: string[] = [];
        if (simulation.status !== "REGRA" || simulation.regra_id !== ruleId) issues.push("Outra regra vence ou não há regra aplicável.");
        if (["ncm", "cfop", "origem", "csosn", "cst", "pis_cst", "cofins_cst"].some((key) =>
          (simulation.resultado?.[key] ?? "") !== (selectedRule.resultado[key] ?? ""))) {
          issues.push("A regra mudou; atualize os perfis e revise novamente.");
        }
        const suggestion = fiscalOutputFromRule(product, selectedRule.resultado);
        issues.push(...suggestion.issues);
        if (suggestion.form && needsFederalCalculation(suggestion.form)) issues.push("PIS/COFINS dependem de cálculo ainda não habilitado.");
        const before = fiscalOutputForm(product);
        const changes: ReviewRow["changes"] = suggestion.form ? fields.filter(([, key]) => before[key] !== suggestion.form?.[key])
          .map(([label, key]) => [label, before[key] || "-", suggestion.form?.[key] || "-"]) : [];
        return { product, version: product.updatedAt!, changes, issues };
      }));
      setReview(rows);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Não foi possível revisar o lote."); }
    finally { setBusy(false); }
  }

  async function applyBatch() {
    if (!canApply || !selectedRule) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const count = await applyFiscalOutputRuleBatch(empresaId, selectedRule.id,
        changed.map((row) => ({ id: row.product.id, updated_at: row.version })), reference.trim());
      setReview(null); setConfirmed(false);
      setNotice(`${count} produto(s) atualizado(s). Vendas anteriores não foram alteradas.`);
      try { await onChanged(); } catch { setNotice(`${count} produto(s) atualizado(s). Atualize a página para conferir os dados.`); }
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Não foi possível aplicar o lote. Nenhum produto foi alterado."); }
    finally { setBusy(false); }
  }

  return <section className="fiscal-rules-section fiscal-batch-section">
    <h3>4. Revisar produtos em lote</h3>
    <p className="hint">Escolha produtos do mesmo NCM e perfil. A regra só propõe códigos; não calcula impostos nem usa a tributação da compra.</p>
    <div className="fiscal-rules-inline">
      <label>NCM dos produtos<select value={ncm} disabled={busy} onChange={(event) => { setNcm(event.target.value); setSelectedIds([]); setRuleId(""); resetReview(); }}>
        <option value="">Selecione um NCM</option>{ncms.map((value) => <option key={value} value={value}>{value}</option>)}
      </select></label>
      <label>Buscar produto<input value={search} disabled={busy} onChange={(event) => { setSearch(event.target.value); setSelectedIds([]); resetReview(); }} placeholder="Código, barras ou descrição" /></label>
    </div>
    {ncm && <>
      <div className="fiscal-batch-toolbar"><span>{eligibleProducts.length} encontrado(s) · {selectedIds.length}/50 selecionado(s)</span>
        <button type="button" className="secondary-button" disabled={busy || !eligibleProducts.length} onClick={() => { setSelectedIds(eligibleProducts.slice(0, 50).map((p) => p.id)); resetReview(); }}>Selecionar até 50</button>
        <button type="button" className="secondary-button" disabled={busy || !selectedIds.length} onClick={() => { setSelectedIds([]); resetReview(); }}>Limpar seleção</button>
      </div>
      <div className="fiscal-batch-products" role="group" aria-label="Produtos para revisão">
        {eligibleProducts.map((p) => <label key={p.id} className="fiscal-batch-product"><input type="checkbox" checked={selectedIds.includes(p.id)} disabled={busy || (!selectedIds.includes(p.id) && selectedIds.length >= 50)} onChange={() => toggle(p.id)} />
          <span><strong>{p.codigo} · {p.descricao}</strong><small>{p.perfilFiscalSaidaId ? "Perfil vinculado" : "Sem perfil"} · CEST {p.cest || "não informado"}</small></span></label>)}
      </div>
      {unlinked.length > 0 && <div className="fiscal-batch-action"><p className="hint">{unlinked.length} selecionado(s) ainda sem este perfil. O vínculo será gravado antes da revisão dos códigos.</p>
        <button type="button" className="secondary-button" disabled={!canManage || busy} onClick={() => void linkUnlinked()}><Link2 size={16} /> Vincular {unlinked.length} ao perfil</button></div>}
      <div className="fiscal-rules-inline fiscal-batch-rule"><label>Regra de saída aprovada<select value={ruleId} disabled={busy} onChange={(event) => { setRuleId(event.target.value); setReference(activeRules.find((r) => r.id === event.target.value)?.fonte_referencia ?? ""); resetReview(); }}>
        <option value="">Selecione uma regra ativa</option>{activeRules.map((r) => <option key={r.id} value={r.id}>{r.nome} · v{r.versao}</option>)}
      </select></label>
        <button type="button" className="primary-button" disabled={!canManage || busy || !selectedIds.length || unlinked.length > 0 || !selectedRule || !companyUf} onClick={() => void reviewBatch()}><Search size={16} /> Revisar lote</button>
      </div>
      {!activeRules.length && <p className="fiscal-feedback warning">Nenhuma regra ativa com este NCM no perfil. Peça ao contador para revisar e ativar uma regra.</p>}
      {!companyUf && <p className="fiscal-feedback warning">Informe a UF da empresa antes de revisar a venda interna.</p>}
    </>}
    {error && <p className="fiscal-feedback error" role="alert">{error}</p>}
    {notice && <p className="fiscal-feedback success" role="status">{notice}</p>}
    {review && <div className="fiscal-batch-review">
      <strong>Prévia: {changed.length} a alterar · {blocked} bloqueado(s) · {review.length - changed.length - blocked} sem mudanças</strong>
      {stale && <p className="fiscal-feedback warning">Um produto foi alterado desde a prévia. Revise o lote novamente.</p>}
      <p className="hint">CEST e observações permanecem. Alíquotas anteriores são limpas se o código fiscal correspondente mudar. Confirme esses dados separadamente com o contador.</p>
      {review.map((row) => <details key={row.product.id} className="fiscal-batch-row" open={row.issues.length > 0}>
        <summary>{row.product.codigo} · {row.product.descricao} <span>{row.issues.length ? "Bloqueado" : row.changes.length ? `${row.changes.length} alteração(ões)` : "Sem mudanças"}</span></summary>
        {row.issues.length > 0 && <p className="fiscal-feedback warning">{row.issues.join(" ")}</p>}
        {row.changes.length > 0 && <div className="fiscal-rules-comparison"><table className="fiscal-preview-comparison"><thead><tr><th>Campo</th><th>Atual</th><th>Proposto</th></tr></thead><tbody>
          {row.changes.map(([label, before, after]) => <tr key={label}><th scope="row">{label}</th><td>{before}</td><td>{after}</td></tr>)}
        </tbody></table></div>}
      </details>)}
      {blocked === 0 && changed.length > 0 && <div className="fiscal-batch-approval">
        <label>Referência da orientação do contador<input value={reference} maxLength={500} disabled={busy || !canManage} onChange={(event) => { setReference(event.target.value); setConfirmed(false); }} placeholder="Ex.: parecer ou mensagem da contabilidade" /></label>
        <label className="fiscal-rules-confirm"><input type="checkbox" checked={confirmed} disabled={!canManage || busy} onChange={(event) => setConfirmed(event.target.checked)} /> Confirmo que o contador aprovou esta regra para os produtos selecionados e a venda interna.</label>
        <button type="button" className="primary-button" disabled={!canApply} onClick={() => void applyBatch()}><Check size={16} /> Aplicar a {changed.length} produto(s)</button>
      </div>}
      {blocked > 0 && <p className="fiscal-feedback warning">Resolva as pendências e revise novamente. Nenhuma alteração deste lote será aplicada enquanto houver bloqueios.</p>}
    </div>}
  </section>;
}
