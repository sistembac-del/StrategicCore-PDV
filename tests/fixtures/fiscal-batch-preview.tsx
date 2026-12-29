import React, { useState } from "react";
import { createRoot } from "react-dom/client";
import { FiscalBatchReview } from "../../src/components/FiscalBatchReview";
import type { FiscalOutputRule } from "../../src/lib/coreflowRepository";
import type { Product } from "../../src/types";
import "../../src/styles/coreflow.css";

const profileId = "c4000000-0000-0000-0000-000000000001";
const companyId = "c2000000-0000-0000-0000-000000000001";
const result = { ncm: "61091000", cfop: "5102", origem: "0", csosn: "102", pis_cst: "49", cofins_cst: "49" };
const rules: FiscalOutputRule[] = [{
  id: "c5000000-0000-0000-0000-000000000001", empresa_id: companyId, perfil_id: profileId,
  nome: "Venda interna", versao: 1, prioridade: 100, vigente_de: "2026-09-01", vigente_ate: null,
  regime_tributario: "simples_nacional", uf_origem: "CE", uf_destino: null, ncm_prefixo: "61",
  cest: null, status: "ativa", resultado: result, fonte_referencia: "Parecer da contabilidade"
}];
const initial: Product[] = [1, 2, 3].map((number) => ({
  id: `c3000000-0000-0000-0000-00000000000${number}`, codigo: `CAM-${number}`, codigoBarras: "",
  descricao: `Camiseta ${number}`, categoria: "Vestuário", marca: "", precoCusto: 20,
  precoVenda: 40, margem: 100, estoqueAtual: 5, estoqueMinimo: 0, unidade: "UN",
  ncm: "61091000", cest: "", cfop: "5405", origem: "0", csosn: "500", cst: "",
  aliquotaIcms: 18, pisSituacaoTributaria: "49", cofinsSituacaoTributaria: "49",
  perfilFiscalSaidaId: number === 3 ? undefined : profileId, updatedAt: "2026-12-15T10:00:00.000Z", ativo: true
}));

function Preview() {
  const [products, setProducts] = useState(initial);
  return <main className="workspace" style={{ maxWidth: 1320, margin: "0 auto", padding: 24 }}>
    <h1>Perfis e regras de saída</h1>
    <FiscalBatchReview empresaId={companyId} profileId={profileId} products={products} rules={rules}
      companyUf="CE" canManage onChanged={async () => {
        setProducts((current) => current.map((p) => ({ ...p, perfilFiscalSaidaId: profileId })));
      }} />
  </main>;
}

createRoot(document.getElementById("root")!).render(<Preview />);
