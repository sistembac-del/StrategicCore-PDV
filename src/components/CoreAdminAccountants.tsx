import { useEffect, useState } from "react";
import { UserRoundCheck } from "lucide-react";
import {
  loadCoreAccountants, saveCoreAccountant,
  type CoreAccountant, type SuperAdminCompanySummary
} from "../lib/coreflowRepository";

export function CoreAdminAccountants({ companies }: { companies: SuperAdminCompanySummary[] }) {
  const [accounts, setAccounts] = useState<CoreAccountant[]>([]);
  const [email, setEmail] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  const [revokeConfirmed, setRevokeConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const existing = accounts.find((item) => item.email.toLowerCase() === email.trim().toLowerCase());
  const activeCompanies = companies.filter((item) => item.ativo);
  const filteredCompanies = activeCompanies.filter((item) => `${item.nomeFantasia} ${item.cnpj}`.toLocaleLowerCase("pt-BR").includes(query.toLocaleLowerCase("pt-BR")));

  async function refresh() {
    try { setAccounts(await loadCoreAccountants()); setError(""); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Falha ao carregar contadores."); }
  }
  useEffect(() => { void refresh(); }, []);

  function edit(account: CoreAccountant) {
    setEmail(account.email);
    setSelectedIds(account.companies.map((item) => item.empresaId));
    setRevokeConfirmed(false); setError(""); setNotice("");
  }
  function toggle(id: string) {
    setRevokeConfirmed(false);
    setSelectedIds((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]);
  }

  async function save() {
    if (!email.trim() || (!selectedIds.length && (!existing || !revokeConfirmed))) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const result = await saveCoreAccountant(email.trim(), selectedIds);
      setNotice(result.invited
        ? "Convite enviado ao contador. O acesso às empresas selecionadas ficará disponível após aceitar o convite."
        : selectedIds.length ? "Empresas autorizadas atualizadas." : "Acesso do contador revogado em todas as empresas.");
      setEmail(""); setSelectedIds([]); setRevokeConfirmed(false);
      await refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Falha ao salvar o acesso do contador."); }
    finally { setBusy(false); }
  }

  return <section className="accountant-admin-section">
    <div className="accountant-admin-heading"><UserRoundCheck size={19} /><h3>Contadores</h3></div>
    <p className="hint">Cada contador entra com e-mail próprio e vê apenas a revisão fiscal das empresas marcadas. Não recebe acesso ao PDV ou às credenciais de emissão.</p>
    <div className="accountant-admin-list">
      {accounts.map((account) => <div key={account.id} className="accountant-admin-row">
        <div><strong>{account.name || account.email}</strong><small>{account.email} · {account.companies.length} empresa(s)</small></div>
        <button type="button" className="secondary-button compact" onClick={() => edit(account)}>Gerenciar</button>
      </div>)}
      {!accounts.length && <p className="hint">Nenhum contador vinculado.</p>}
    </div>
    <form className="accountant-admin-form" onSubmit={(event) => { event.preventDefault(); void save(); }}>
      <div className="accountant-admin-form-head"><h4>{existing ? `Acessos de ${existing.email}` : "Convidar contador"}</h4>
        {email && <button type="button" className="secondary-button compact" onClick={() => { setEmail(""); setSelectedIds([]); setRevokeConfirmed(false); }}>Nova conta</button>}</div>
      <label>E-mail do contador<input type="email" required maxLength={254} value={email} disabled={busy} onChange={(event) => { setEmail(event.target.value); setSelectedIds([]); setRevokeConfirmed(false); }} placeholder="contador@escritorio.com.br" /></label>
      <label>Buscar empresa<input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Nome ou CNPJ" /></label>
      <div className="accountant-company-list" role="group" aria-label="Empresas autorizadas">
        {filteredCompanies.map((company) => <label key={company.id}><input type="checkbox" checked={selectedIds.includes(company.id)} disabled={busy} onChange={() => toggle(company.id)} />
          <span><strong>{company.nomeFantasia}</strong><small>{company.cnpj} · {company.uf}</small></span></label>)}
        {!filteredCompanies.length && <p className="hint">Nenhuma empresa encontrada.</p>}
      </div>
      <p className="hint">{selectedIds.length} empresa(s) selecionada(s).</p>
      {existing && selectedIds.length === 0 && <label className="accountant-revoke-confirm"><input type="checkbox" checked={revokeConfirmed} onChange={(event) => setRevokeConfirmed(event.target.checked)} /> Confirmo a revogação de todos os acessos deste contador.</label>}
      {error && <p className="fiscal-feedback error" role="alert">{error}</p>}
      {notice && <p className="fiscal-feedback success" role="status">{notice}</p>}
      <button className="primary-button" type="submit" disabled={busy || !email.trim() || (!selectedIds.length && (!existing || !revokeConfirmed))}>
        {busy ? "Salvando..." : existing ? selectedIds.length ? "Salvar empresas" : "Revogar acessos" : "Enviar convite"}
      </button>
    </form>
  </section>;
}
