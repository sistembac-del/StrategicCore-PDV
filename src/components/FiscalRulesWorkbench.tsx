import { useEffect, useMemo, useState } from "react";
import { Check, FlaskConical, Link2, Plus, RefreshCcw, X } from "lucide-react";
import type { Product } from "../types";
import { FiscalBatchReview } from "./FiscalBatchReview";
import { fiscalOutputForm, fiscalOutputFromRule, needsFederalCalculation, type FiscalOutputForm } from "../lib/fiscalOutput";
import {
  assignFiscalOutputProfile, createFiscalOutputProfile, createFiscalOutputRule,
  loadFiscalOutputRules, setFiscalOutputRuleStatus, simulateFiscalOutputRule,
  type FiscalOutputProfile, type FiscalOutputRule, type FiscalRuleSimulation
} from "../lib/coreflowRepository";

const today = () => new Date().toLocaleDateString("en-CA");
const clean = (value: string) => value.trim() || null;

export function FiscalRulesWorkbench({ empresaId, products, companyUf, companyRegime, canManage, licenseMessage, onProductAssigned, onSaveFiscalOutput }: {
  empresaId?: string;
  products: Product[];
  companyUf?: string;
  companyRegime?: string;
  canManage: boolean;
  licenseMessage: string;
  onProductAssigned: () => Promise<unknown>;
  onSaveFiscalOutput: (productId: string, form: FiscalOutputForm) => Promise<boolean>;
}) {
  const [profiles, setProfiles] = useState<FiscalOutputProfile[]>([]);
  const [rules, setRules] = useState<FiscalOutputRule[]>([]);
  const [profileId, setProfileId] = useState("");
  const [productId, setProductId] = useState("");
  const [newProfile, setNewProfile] = useState("");
  const [ruleFormOpen, setRuleFormOpen] = useState(false);
  const [name, setName] = useState("");
  const [version, setVersion] = useState(1);
  const [priority, setPriority] = useState(100);
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState("");
  const [regime, setRegime] = useState("");
  const [originUf, setOriginUf] = useState("");
  const [destinationUf, setDestinationUf] = useState("");
  const [ncmPrefix, setNcmPrefix] = useState("");
  const [cest, setCest] = useState("");
  const [result, setResult] = useState({ ncm: "", cfop: "", origem: "", csosn: "", cst: "", pis_cst: "", cofins_cst: "" });
  const [source, setSource] = useState("");
  const [simulationDate, setSimulationDate] = useState(today);
  const [simulationUf, setSimulationUf] = useState(companyUf ?? "");
  const [simulation, setSimulation] = useState<FiscalRuleSimulation | null>(null);
  const [simulatedProductSnapshot, setSimulatedProductSnapshot] = useState("");
  const [accountantConfirmed, setAccountantConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const selectedProduct = products.find((product) => product.id === productId);
  const currentRules = useMemo(() => rules.filter((rule) => rule.perfil_id === profileId), [rules, profileId]);
  const selectedRule = rules.find((rule) => rule.id === simulation?.regra_id && rule.status === "ativa");
  const suggestion = simulation?.status === "REGRA" && selectedProduct && selectedRule
    ? fiscalOutputFromRule(selectedProduct, simulation.resultado ?? {}) : null;
  const currentFiscal = selectedProduct ? fiscalOutputForm(selectedProduct) : null;
  const changedFields = suggestion?.form && currentFiscal ? ([
    ["NCM", "ncm"], ["CFOP", "cfop"], ["Origem", "origem"], ["CSOSN", "csosn"],
    ["CST ICMS", "cst"], ["Alíquota ICMS (%)", "aliquotaIcms"],
    ["CST PIS", "pisSituacaoTributaria"], ["Alíquota PIS (%)", "pisAliquotaPorcentual"],
    ["CST COFINS", "cofinsSituacaoTributaria"], ["Alíquota COFINS (%)", "cofinsAliquotaPorcentual"]
  ] as const).filter(([, key]) => currentFiscal[key] !== suggestion.form?.[key]) : [];
  const productUnchanged = currentFiscal && JSON.stringify(currentFiscal) === simulatedProductSnapshot;
  const canApply = canManage && !busy && simulationDate === today() && Boolean(selectedRule?.fonte_referencia?.trim())
    && Boolean(productUnchanged) && Boolean(suggestion?.form && suggestion.issues.length === 0
      && !needsFederalCalculation(suggestion.form)) && accountantConfirmed && changedFields.length > 0;

  async function refresh() {
    if (!empresaId) return;
    setLoading(true);
    try {
      const data = await loadFiscalOutputRules(empresaId);
      setProfiles(data.profiles);
      setRules(data.rules);
      setProfileId((current) => data.profiles.some((profile) => profile.id === current) ? current : data.profiles[0]?.id ?? "");
      setError("");
      setSimulation(null);
      setAccountantConfirmed(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível carregar os perfis fiscais.");
    } finally { setLoading(false); }
  }

  useEffect(() => { void refresh(); }, [empresaId]);
  useEffect(() => { setSimulationUf(companyUf ?? ""); }, [companyUf]);
  useEffect(() => { setRegime(companyRegime ?? ""); }, [companyRegime]);
  useEffect(() => { setOriginUf(companyUf ?? ""); }, [companyUf]);
  useEffect(() => { setSimulation(null); setAccountantConfirmed(false); setSimulatedProductSnapshot(""); }, [productId, profileId]);

  async function act(action: () => Promise<unknown>, success: string) {
    setBusy(true); setError(""); setNotice("");
    try { await action(); await refresh(); setNotice(success); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Não foi possível concluir a operação."); }
    finally { setBusy(false); }
  }

  if (!empresaId) return <p className="fiscal-feedback warning">Entre em uma empresa para configurar perfis fiscais.</p>;

  return <div className="fiscal-rules-workbench">
    <div className="fiscal-output-heading">
      <div><h2>Perfis e regras de saída</h2><span>Venda de balcão · NFC-e · simulação administrativa</span></div>
      <button type="button" className="secondary-button" onClick={() => void refresh()} disabled={loading} title="Atualizar perfis e regras"><RefreshCcw size={16} /> Atualizar</button>
    </div>
    <p className="fiscal-feedback warning">Ativar uma regra não altera produtos ou vendas. Aplicar seus códigos a um produto exige revisão contábil confirmada; não há cálculo automático de impostos.</p>
    {licenseMessage && <p className="fiscal-feedback warning">{licenseMessage}</p>}
    {!canManage && !licenseMessage && <p className="fiscal-feedback warning">Somente admin com permissão fiscal ou contador autorizado pode alterar perfis e regras.</p>}
    {error && <p className="fiscal-feedback error" role="alert">{error}</p>}
    {notice && <p className="fiscal-feedback success" role="status">{notice}</p>}

    <section className="fiscal-rules-section">
      <h3>1. Perfil do produto</h3>
      <form className="fiscal-rules-inline" onSubmit={(event) => {
        event.preventDefault();
        if (!canManage) return;
        void act(async () => {
          const created = await createFiscalOutputProfile(empresaId, newProfile, "");
          setProfileId(created.id); setNewProfile("");
        }, "Perfil criado.");
      }}>
        <label>Nome do perfil<input required minLength={3} maxLength={100} value={newProfile} onChange={(event) => setNewProfile(event.target.value)} placeholder="Ex.: vestuário nacional" /></label>
        <button className="primary-button" type="submit" disabled={!canManage || busy || newProfile.trim().length < 3}><Plus size={16} /> Criar perfil</button>
      </form>
      <div className="fiscal-rules-inline">
        <label>Perfil de trabalho<select aria-label="Perfil de trabalho" value={profileId} onChange={(event) => setProfileId(event.target.value)}><option value="">Selecione</option>{profiles.map((profile) => <option key={profile.id} value={profile.id}>{profile.nome}</option>)}</select></label>
        <span className="hint">{profiles.length} {profiles.length === 1 ? "perfil" : "perfis"} · {currentRules.length} {currentRules.length === 1 ? "regra" : "regras"}</span>
      </div>
      <form className="fiscal-rules-inline" onSubmit={(event) => {
        event.preventDefault();
        if (!canManage || !productId) return;
        void act(async () => {
          await assignFiscalOutputProfile(empresaId, productId, profileId || null);
          await onProductAssigned();
        }, "Vínculo do produto atualizado.");
      }}>
        <label>Produto<select aria-label="Produto para vincular" value={productId} onChange={(event) => setProductId(event.target.value)}><option value="">Selecione</option>{products.map((product) => <option key={product.id} value={product.id}>{product.codigo} · {product.descricao}</option>)}</select></label>
        <button className="secondary-button" type="submit" disabled={!canManage || busy || !productId}><Link2 size={16} /> {profileId ? "Vincular perfil" : "Desvincular perfil"}</button>
      </form>
      {selectedProduct && <p className="hint">Perfil atual deste produto: {profiles.find((profile) => profile.id === selectedProduct.perfilFiscalSaidaId)?.nome ?? "nenhum"}.</p>}
    </section>

    <section className="fiscal-rules-section">
      <h3>2. Regras deste perfil</h3>
      <div className="fiscal-rules-list">{currentRules.map((rule) => <div className="fiscal-rules-row" key={rule.id}>
        <div><strong>{rule.nome} · v{rule.versao}</strong><small>{rule.status === "ativa" ? "Ativa" : rule.status === "rascunho" ? "Rascunho" : "Aposentada"} · prioridade {rule.prioridade} · {rule.vigente_de} a {rule.vigente_ate ?? "sem fim"}</small><small>Fonte: {rule.fonte_referencia || "não informada"}</small></div>
        {rule.status === "rascunho" && <button type="button" className="secondary-button" disabled={!canManage || busy} onClick={() => void act(() => setFiscalOutputRuleStatus(rule.id, "ativa"), "Regra ativada. Nenhum produto foi alterado.")}><Check size={16} /> Ativar regra</button>}
        {rule.status === "ativa" && <button type="button" className="secondary-button" disabled={!canManage || busy} onClick={() => void act(() => setFiscalOutputRuleStatus(rule.id, "aposentada"), "Regra aposentada.")}><X size={16} /> Aposentar</button>}
      </div>)}{!currentRules.length && <p className="hint">Nenhuma regra neste perfil.</p>}</div>
    </section>

    <section className="fiscal-rules-section">
      <div className="fiscal-rules-section-heading"><h3>Nova regra</h3><button type="button" className="secondary-button" aria-expanded={ruleFormOpen} onClick={() => setRuleFormOpen((open) => !open)}>{ruleFormOpen ? <X size={16} /> : <Plus size={16} />}{ruleFormOpen ? "Fechar formulário" : "Criar regra"}</button></div>
      {ruleFormOpen && <>
      <p className="hint">A nova regra começa como rascunho. Ela não muda a tributação cadastrada no produto.</p>
      <form className="fiscal-rules-form" onSubmit={(event) => {
        event.preventDefault();
        if (!canManage || !profileId) return;
        void act(async () => {
          await createFiscalOutputRule({ empresaId, perfilId: profileId, nome: name, versao: version, prioridade: priority,
            vigenteDe: startDate, vigenteAte: clean(endDate), regime: clean(regime), ufOrigem: clean(originUf),
            ufDestino: clean(destinationUf), ncmPrefixo: clean(ncmPrefix), cest: clean(cest),
            resultado: Object.fromEntries(Object.entries(result).filter(([, value]) => value.trim())), fonte: source });
          setName(""); setVersion((current) => current + 1);
        }, "Rascunho criado. Revise antes de ativar.");
      }}>
        <fieldset className="fiscal-rules-group"><legend>Identificação e vigência</legend>
        <div className="fiscal-rules-fields">
          <label>Nome<input required minLength={3} maxLength={100} value={name} onChange={(event) => setName(event.target.value)} /></label>
          <label>Versão<input required type="number" min="1" step="1" value={version} onChange={(event) => setVersion(Number(event.target.value))} /></label>
          <label>Prioridade (menor vence)<input required type="number" min="1" max="9999" step="1" value={priority} onChange={(event) => setPriority(Number(event.target.value))} /></label>
          <label>Início da vigência<input required type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} /></label>
          <label>Fim da vigência<input type="date" min={startDate} value={endDate} onChange={(event) => setEndDate(event.target.value)} /></label>
        </div></fieldset>
        <fieldset className="fiscal-rules-group"><legend>Condições de aplicação</legend>
        <div className="fiscal-rules-fields">
          <label>Regime tributário<select value={regime} onChange={(event) => setRegime(event.target.value)}>
            <option value="">Qualquer regime</option><option value="simples_nacional">Simples Nacional</option>
            <option value="lucro_presumido">Lucro Presumido</option><option value="lucro_real">Lucro Real</option><option value="mei">MEI</option>
          </select></label>
          <label>UF origem<input maxLength={2} value={originUf} onChange={(event) => setOriginUf(event.target.value.toUpperCase())} placeholder="Todas se vazio" /></label>
          <label>UF destino<input maxLength={2} value={destinationUf} onChange={(event) => setDestinationUf(event.target.value.toUpperCase())} placeholder="Todas se vazio" /></label>
          <label>Prefixo NCM<input inputMode="numeric" maxLength={8} value={ncmPrefix} onChange={(event) => setNcmPrefix(event.target.value.replace(/\D/g, ""))} placeholder="2, 4, 6 ou 8 dígitos" /></label>
          <label>CEST<input inputMode="numeric" maxLength={7} value={cest} onChange={(event) => setCest(event.target.value.replace(/\D/g, ""))} placeholder="Todos se vazio" /></label>
        </div></fieldset>
        <fieldset className="fiscal-rules-group"><legend>Códigos propostos pela regra</legend>
        <button className="secondary-button fiscal-rules-suggestion" type="button" onClick={() => setResult((current) => ({ ...current, cfop: "5102" }))}>Sugerir CFOP 5102</button>
        <p className="hint">Venda interna de mercadoria adquirida de terceiros. Os demais códigos devem vir da orientação contábil, não do CFOP.</p>
        <div className="fiscal-rules-fields">
          {([ ["ncm", "NCM"], ["cfop", "CFOP"], ["origem", "Origem"], ["csosn", "CSOSN"], ["cst", "CST ICMS"], ["pis_cst", "CST PIS"], ["cofins_cst", "CST COFINS"] ] as const).map(([key, label]) =>
            <label key={key}>{label}<input inputMode="numeric" value={result[key]} onChange={(event) => setResult((current) => ({ ...current, [key]: event.target.value.replace(/\D/g, "") }))} /></label>)}
        </div></fieldset>
        <label>Fonte da orientação fiscal<input required minLength={3} maxLength={500} value={source} onChange={(event) => setSource(event.target.value)} placeholder="Ex.: parecer ou orientação da contabilidade" /></label>
        <button className="primary-button" type="submit" disabled={!canManage || busy || !profileId}><Plus size={16} /> Salvar rascunho</button>
      </form>
      </>}
    </section>

    <section className="fiscal-rules-section">
      <h3>3. Testar o resultado</h3>
      <form className="fiscal-rules-inline" onSubmit={async (event) => {
        event.preventDefault(); if (!productId) return;
        if (companyUf && simulationUf !== companyUf) {
          setError("A simulação atual cobre somente venda interna na UF da empresa.");
          setSimulation(null);
          return;
        }
        setBusy(true); setError(""); setSimulation(null); setAccountantConfirmed(false);
        try {
          const simulated = await simulateFiscalOutputRule(empresaId, productId, simulationDate, simulationUf);
          setSimulation(simulated);
          setSimulatedProductSnapshot(selectedProduct ? JSON.stringify(fiscalOutputForm(selectedProduct)) : "");
        }
        catch (cause) { setError(cause instanceof Error ? cause.message : "Falha na simulação."); }
        finally { setBusy(false); }
      }}>
        <label>Produto<select required aria-label="Produto para simular" value={productId} onChange={(event) => setProductId(event.target.value)}><option value="">Selecione</option>{products.map((product) => <option key={product.id} value={product.id}>{product.codigo} · {product.descricao}</option>)}</select></label>
        <label>Data da venda<input required type="date" value={simulationDate} onChange={(event) => setSimulationDate(event.target.value)} /></label>
        {companyUf ? <div className="fiscal-rules-fixed-uf"><span>UF de destino</span><strong>{companyUf}</strong><small>Simulação de venda interna</small></div>
          : <label>UF de destino<input required maxLength={2} pattern="[A-Z]{2}" value={simulationUf} onChange={(event) => setSimulationUf(event.target.value.toUpperCase())} /></label>}
        <button className="primary-button" type="submit" disabled={!productId || busy}><FlaskConical size={16} /> Simular</button>
      </form>
      {simulation && <div className="fiscal-rules-result" role="status">
        <strong>{simulation.status === "REGRA" ? `Regra encontrada: ${simulation.nome} · v${simulation.versao}` : simulation.status === "SEM_PERFIL" ? "Produto sem perfil vinculado" : "Nenhuma regra aplicável a esta venda"}</strong>
        {simulation.resultado && <dl>{Object.entries(simulation.resultado).map(([key, value]) => <div key={key}><dt>{{ pis_cst: "CST PIS", cofins_cst: "CST COFINS", csosn: "CSOSN", cst: "CST ICMS" }[key] ?? key.toUpperCase()}</dt><dd>{value}</dd></div>)}</dl>}
        <details className="fiscal-rules-trace"><summary>Ver regras consideradas ({simulation.trace.length})</summary><p>{simulation.trace.map((match) => `v${match.versao} · prioridade ${match.prioridade}`).join("; ") || "Nenhuma regra compatível."}</p></details>
        <small>Simular não altera vendas ou produtos. A emissão usa a tributação cadastrada no produto.</small>
        {suggestion && selectedProduct && <div className="fiscal-rules-apply">
          <h4>Preencher este produto com a regra</h4>
          <p className="hint">{selectedProduct.descricao} · Fonte registrada: {selectedRule?.fonte_referencia || "não informada"}. Confira a regra com o contador antes de salvar. Vendas anteriores não mudam.</p>
          <p className="hint">CEST atual: {selectedProduct.cest || "não informado"}. Esta regra não altera o CEST nem define alíquotas; confirme esses dados separadamente.</p>
          {changedFields.length > 0 && currentFiscal && suggestion.form && <div className="fiscal-rules-comparison"><table className="fiscal-preview-comparison"><thead><tr><th>Campo</th><th>Atual</th><th>Proposto</th></tr></thead><tbody>
            {changedFields.map(([label, key]) => <tr key={key}><th scope="row">{label}</th><td>{currentFiscal[key] || "-"}</td><td>{suggestion.form?.[key] || "-"}</td></tr>)}
          </tbody></table></div>}
          {!changedFields.length && suggestion.form && <p className="hint">O produto já tem os mesmos códigos desta regra.</p>}
          {suggestion.issues.length > 0 && <p className="fiscal-feedback warning">Revise antes de aplicar: {suggestion.issues.join("; ")}.</p>}
          {suggestion.form && needsFederalCalculation(suggestion.form) && <p className="fiscal-feedback warning">Esta regra usa CST de PIS/COFINS que exige cálculo ainda não habilitado. O cadastro automático está bloqueado.</p>}
          {simulationDate !== today() && <p className="fiscal-feedback warning">Para preencher o produto, simule novamente com a data de hoje.</p>}
          {!productUnchanged && <p className="fiscal-feedback warning">O produto mudou desde a simulação. Simule novamente.</p>}
          <label className="fiscal-rules-confirm"><input type="checkbox" checked={accountantConfirmed} onChange={(event) => setAccountantConfirmed(event.target.checked)} disabled={!canManage || !suggestion.form || suggestion.issues.length > 0} /> Confirmo que o contador revisou estes códigos para este produto e operação.</label>
          <button className="primary-button" type="button" disabled={!canApply} onClick={async () => {
            if (!empresaId || !selectedProduct || !suggestion?.form || !canApply) return;
            setBusy(true); setError(""); setNotice("");
            try {
              const fresh = await simulateFiscalOutputRule(empresaId, selectedProduct.id, today(), companyUf || simulationUf);
              if (fresh.status !== "REGRA" || fresh.regra_id !== simulation?.regra_id || JSON.stringify(fresh.resultado) !== JSON.stringify(simulation?.resultado)) {
                throw new Error("A regra mudou desde a simulação. Simule novamente antes de salvar.");
              }
              const saved = await onSaveFiscalOutput(selectedProduct.id, suggestion.form);
              if (saved) { setNotice("Códigos salvos no produto para novas vendas. Confira o cadastro com o contador."); setSimulation(null); setAccountantConfirmed(false); }
              else setError("Não foi possível salvar. Confira o aviso do sistema.");
            } catch (cause) { setError(cause instanceof Error ? cause.message : "Falha ao aplicar a regra."); }
            finally { setBusy(false); }
          }}>Salvar códigos neste produto</button>
        </div>}
      </div>}
    </section>
    {profileId && <FiscalBatchReview key={profileId} empresaId={empresaId} profileId={profileId} rules={rules}
      products={products} companyUf={companyUf} canManage={canManage} onChanged={onProductAssigned} />}
  </div>;
}
