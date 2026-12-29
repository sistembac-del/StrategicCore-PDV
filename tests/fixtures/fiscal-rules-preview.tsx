import React, { useState } from "react";
import { createRoot } from "react-dom/client";
import { FiscalRulesWorkbench } from "../../src/components/FiscalRulesWorkbench";
import type { Product } from "../../src/types";
import "../../src/styles/coreflow.css";

const products: Product[] = [{
  id: "c3000000-0000-0000-0000-000000000001", codigo: "CAM-001", codigoBarras: "7890000000000",
  descricao: "Camiseta de algodão", categoria: "Vestuário", marca: "", precoCusto: 20,
  precoVenda: 40, margem: 100, estoqueAtual: 5, estoqueMinimo: 0, unidade: "UN",
  ncm: "61091000", cest: "", cfop: "", origem: "0", csosn: "102", cst: "",
  perfilFiscalSaidaId: "c4000000-0000-0000-0000-000000000001", ativo: true
}];

function Preview() {
  const [items, setItems] = useState(products);
  const [saveCount, setSaveCount] = useState(0);
  return <main className="workspace" style={{ maxWidth: 1320, margin: "0 auto", padding: 24 }}>
    <h1>Configurações Fiscais</h1>
    <output aria-label="Produtos salvos">{saveCount}</output>
    <FiscalRulesWorkbench empresaId="c2000000-0000-0000-0000-000000000001" products={items} companyUf="CE"
      companyRegime="simples_nacional" canManage licenseMessage="" onProductAssigned={async () => undefined}
      onSaveFiscalOutput={async (productId, form) => {
        setItems((current) => current.map((item) => item.id === productId ? {
          ...item, ncm: form.ncm, cfop: form.cfop, origem: form.origem, csosn: form.csosn, cst: form.cst,
          pisSituacaoTributaria: form.pisSituacaoTributaria, cofinsSituacaoTributaria: form.cofinsSituacaoTributaria
        } : item));
        setSaveCount((count) => count + 1);
        return true;
      }} />
  </main>;
}

createRoot(document.getElementById("root")!).render(<Preview />);
