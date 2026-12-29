import React from "react";
import { createRoot } from "react-dom/client";
import { AccountantPortal } from "../../src/components/AccountantPortal";
import { CoreAdminAccountants } from "../../src/components/CoreAdminAccountants";
import type { AccountantCompany, SuperAdminCompanySummary } from "../../src/lib/coreflowRepository";
import "../../src/styles/coreflow.css";

const accountantCompanies: AccountantCompany[] = [
  { empresaId: "f2000000-0000-0000-0000-000000000001", nome: "Loja A", cnpj: "90000000000100", uf: "CE", regimeTributario: "simples_nacional" },
  { empresaId: "f2000000-0000-0000-0000-000000000002", nome: "Loja B", cnpj: "90000000000200", uf: "MA", regimeTributario: "simples_nacional" }
];
const adminCompanies: SuperAdminCompanySummary[] = accountantCompanies.map((company) => ({
  id: company.empresaId, razaoSocial: company.nome, nomeFantasia: company.nome, cnpj: company.cnpj,
  uf: company.uf, municipio: "Cidade", ativo: true, totalUsuarios: 1, totalProdutos: 1,
  totalVendas: 0, faturamentoTotal: 0, nfceAutorizadas: 0, nfceRejeitadas: 0
}));

createRoot(document.getElementById("root")!).render(
  new URLSearchParams(window.location.search).get("mode") === "admin"
    ? <main className="accountant-portal"><CoreAdminAccountants companies={adminCompanies} /></main>
    : <AccountantPortal companies={new URLSearchParams(window.location.search).get("mode") === "revoked" ? [] : accountantCompanies} onLogout={async () => undefined} />
);
