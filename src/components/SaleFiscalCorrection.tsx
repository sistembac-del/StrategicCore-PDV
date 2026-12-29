import { useState } from "react";
import { Save, X } from "lucide-react";
import type { SaleItemRecord } from "../lib/coreflowRepository";
import { fiscalOutputIssues, needsFederalCalculation, saleItemFiscalForm, type FiscalOutputForm } from "../lib/fiscalOutput";
import { ProductFiscalFields } from "./ProductFiscalFields";

export function SaleFiscalCorrection({ item, onSave, onClose }: {
  item: SaleItemRecord;
  onSave: (form: FiscalOutputForm, reason: string) => Promise<void>;
  onClose: () => void;
}) {
  const [form, setForm] = useState(() => saleItemFiscalForm(item));
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const issues = fiscalOutputIssues(form);

  return <div className="modal-backdrop" role="presentation" onMouseDown={() => { if (!busy) onClose(); }}>
    <section className="modal-card fiscal-correction-modal" role="dialog" aria-modal="true" aria-label={`Corrigir dados fiscais de ${item.descricao}`} onMouseDown={(event) => event.stopPropagation()}>
      <div className="modal-header">
        <div><span className="eyebrow">Revisão fiscal da venda</span><h2>Corrigir dados fiscais</h2><p>{item.descricao} · revisão {item.revisaoFiscal ?? 0}</p></div>
        <button type="button" className="icon-button" title="Fechar" aria-label="Fechar" disabled={busy} onClick={onClose}><X size={18} /></button>
      </div>
      <p className="fiscal-feedback warning">A alteração vale apenas para este item da venda pendente ou rejeitada. Preço, quantidade, estoque e cadastro do produto não mudam.</p>
      <form className="fiscal-output-form" onSubmit={async (event) => {
        event.preventDefault();
        if (busy || issues.length || reason.trim().length < 15) return;
        setBusy(true); setError("");
        try { await onSave(form, reason.trim()); onClose(); }
        catch (cause) { setError(cause instanceof Error ? cause.message : "Falha ao corrigir o item fiscal."); }
        finally { setBusy(false); }
      }}>
        <fieldset className="fiscal-output-lock" disabled={busy}>
          <ProductFiscalFields value={form} autoOpenCest={false} onChange={(patch) => setForm((current) => ({ ...current, ...patch }))} />
          <div className="fiscal-output-fields">
            <label>Unidade comercial fiscal<input required maxLength={6} value={form.unidadeComercialFiscal} onChange={(event) => setForm({ ...form, unidadeComercialFiscal: event.target.value.toUpperCase() })} /></label>
            <label>Alíquota ICMS (%)<input type="number" min="0" max="100" step="0.01" value={form.aliquotaIcms} onChange={(event) => setForm({ ...form, aliquotaIcms: event.target.value })} /></label>
          </div>
          <fieldset className="fiscal-output-federal"><legend>Impostos federais</legend>
            <div className="fiscal-output-fields">
              <label>CST PIS<input required inputMode="numeric" maxLength={2} value={form.pisSituacaoTributaria} onChange={(event) => setForm({ ...form, pisSituacaoTributaria: event.target.value.replace(/\D/g, "").slice(0, 2) })} /></label>
              <label>Alíquota PIS (%)<input type="number" min="0" max="100" step="0.0001" value={form.pisAliquotaPorcentual} onChange={(event) => setForm({ ...form, pisAliquotaPorcentual: event.target.value })} /></label>
              <label>CST COFINS<input required inputMode="numeric" maxLength={2} value={form.cofinsSituacaoTributaria} onChange={(event) => setForm({ ...form, cofinsSituacaoTributaria: event.target.value.replace(/\D/g, "").slice(0, 2) })} /></label>
              <label>Alíquota COFINS (%)<input type="number" min="0" max="100" step="0.0001" value={form.cofinsAliquotaPorcentual} onChange={(event) => setForm({ ...form, cofinsAliquotaPorcentual: event.target.value })} /></label>
            </div>
          </fieldset>
          <label>Justificativa da correção<textarea required minLength={15} maxLength={500} rows={3} value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Motivo da revisão e referência da orientação fiscal" /></label>
          {issues.length > 0 && <p className="fiscal-feedback warning" role="status">Pendências: {issues.join("; ")}.</p>}
          {needsFederalCalculation(form) && <p className="fiscal-feedback warning">CST tributado pode ser salvo para revisão, mas a emissão continua bloqueada até existir cálculo fiscal validado.</p>}
          {error && <p className="fiscal-feedback danger" role="alert">{error}</p>}
          <button type="submit" className="primary-button" disabled={busy || issues.length > 0 || reason.trim().length < 15}><Save size={16} /> {busy ? "Salvando..." : "Salvar correção fiscal"}</button>
        </fieldset>
      </form>
    </section>
  </div>;
}
