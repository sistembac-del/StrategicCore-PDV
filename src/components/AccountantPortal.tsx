import { useEffect, useRef, useState } from "react";
import { LogOut, RefreshCcw } from "lucide-react";
import type { Product } from "../types";
import type { FiscalOutputForm } from "../lib/fiscalOutput";
import { fiscalOutputIssues } from "../lib/fiscalOutput";
import { loadAccountantProducts, saveAccountantFiscalOutput, type AccountantCompany } from "../lib/coreflowRepository";
import { FiscalOutputProducts } from "./FiscalOutputProducts";
import { FiscalRulesWorkbench } from "./FiscalRulesWorkbench";

export function AccountantPortal({ companies, onLogout }: {
  companies: AccountantCompany[];
  onLogout: () => Promise<void>;
}) {
  const [companyId, setCompanyId] = useState(companies[0]?.empresaId ?? "");
  const [tab, setTab] = useState<"products" | "rules">("products");
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const activeCompanyId = useRef(companyId);
  activeCompanyId.current = companyId;
  const company = companies.find((item) => item.empresaId === companyId);

  async function refreshProducts(id = companyId) {
    if (!id) return;
    const data = await loadAccountantProducts(id);
    if (id === activeCompanyId.current) setProducts(data);
  }

  useEffect(() => {
    let cancelled = false;
    setProducts([]); setError(""); setNotice("");
    if (!companyId) return;
    setLoading(true);
    loadAccountantProducts(companyId).then((data) => { if (!cancelled) setProducts(data); })
      .catch((cause) => { if (!cancelled) setError(cause instanceof Error ? cause.message : "Falha ao carregar produtos fiscais."); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [companyId]);

  async function saveProduct(productId: string, form: FiscalOutputForm) {
    const issues = fiscalOutputIssues(form);
    if (issues.length) { setError(`Dados pendentes: ${issues.join("; ")}.`); return false; }
    setError(""); setNotice("");
    try {
      await saveAccountantFiscalOutput(companyId, productId, form);
      setNotice("Dados fiscais salvos. Vendas anteriores não foram alteradas.");
      try { await refreshProducts(); }
      catch { setNotice("Dados fiscais salvos. Atualize a lista para conferir os dados."); }
      return true;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível salvar os dados fiscais.");
      return false;
    }
  }

  if (!companies.length) return <main className="accountant-portal">
    <header className="accountant-header"><div><span className="eyebrow">Strategic Core Systems</span><h1>Revisão fiscal</h1></div>
      <button type="button" className="icon-button" title="Sair" aria-label="Sair" onClick={() => void onLogout()}><LogOut size={18} /></button></header>
    <p className="fiscal-feedback warning">Nenhuma empresa está autorizada para esta conta. Solicite acesso ao Core Admin.</p>
  </main>;

  return <main className="accountant-portal">
    <header className="accountant-header">
      <div><span className="eyebrow">Strategic Core Systems</span><h1>Revisão fiscal</h1></div>
      <button type="button" className="icon-button" title="Sair" aria-label="Sair" onClick={() => void onLogout()}><LogOut size={18} /></button>
    </header>
    <div className="accountant-toolbar">
      <label>Empresa
        <select aria-label="Empresa para revisão fiscal" value={companyId} onChange={(event) => setCompanyId(event.target.value)}>
          {companies.map((item) => <option key={item.empresaId} value={item.empresaId}>{item.nome} · {item.cnpj}</option>)}
        </select>
      </label>
      <button type="button" className="secondary-button" disabled={loading || !companyId} onClick={async () => {
        setLoading(true); setError("");
        try { await refreshProducts(); } catch (cause) { setError(cause instanceof Error ? cause.message : "Falha ao atualizar produtos."); }
        finally { setLoading(false); }
      }}><RefreshCcw size={16} /> Atualizar</button>
    </div>
    {company && <p className="accountant-context">{company.uf} · {company.regimeTributario.replace(/_/g, " ")} · Acesso fiscal autorizado pelo Core Admin</p>}
    <div className="fiscal-tabs" role="tablist" aria-label="Áreas de revisão fiscal">
      <button type="button" role="tab" aria-selected={tab === "products"} className={tab === "products" ? "active" : ""} onClick={() => setTab("products")}>Tributação de saída</button>
      <button type="button" role="tab" aria-selected={tab === "rules"} className={tab === "rules" ? "active" : ""} onClick={() => setTab("rules")}>Perfis e regras</button>
    </div>
    {loading && <p className="hint" role="status">Carregando produtos fiscais...</p>}
    {error && <p className="fiscal-feedback error" role="alert">{error}</p>}
    {notice && <p className="fiscal-feedback success" role="status">{notice}</p>}
    {!loading && company && (tab === "products"
      ? <FiscalOutputProducts key={`${companyId}-products`} products={products} canManage licenseMessage="" onSave={saveProduct} />
      : <FiscalRulesWorkbench key={`${companyId}-rules`} empresaId={companyId} products={products}
          companyUf={company.uf} companyRegime={company.regimeTributario} canManage licenseMessage=""
          onProductAssigned={() => refreshProducts()} onSaveFiscalOutput={saveProduct} />)}
  </main>;
}
