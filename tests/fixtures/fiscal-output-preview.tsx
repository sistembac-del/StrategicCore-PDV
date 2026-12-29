import React, { useState } from "react";
import { createRoot } from "react-dom/client";
import { FiscalOutputProducts } from "../../src/components/FiscalOutputProducts";
import type { Product } from "../../src/types";
import "../../src/styles/coreflow.css";

const initial: Product = {
  id: "test-product", codigo: "PRD-001", codigoBarras: "7890000000000", descricao: "Camiseta de algodão para teste fiscal",
  categoria: "Vestuário", marca: "", precoCusto: 20, precoVenda: 40, margem: 100,
  estoqueAtual: 5, estoqueMinimo: 0, unidade: "UN", ncm: "61091000", cest: "", cfop: "5102",
  origem: "0", csosn: "102", cst: "", ativo: true
};

function Preview() {
  const [products, setProducts] = useState([initial]);
  const [saved, setSaved] = useState(0);
  return <main className="workspace" style={{ maxWidth: 1320, margin: "0 auto", padding: 24 }}>
    <h1>Configurações Fiscais</h1>
    <span aria-label="Gravações simuladas" style={{ position: "absolute", left: -9999 }}>{saved}</span>
    <FiscalOutputProducts products={products} canManage licenseMessage="" onSave={async (productId, form) => {
      setProducts((current) => current.map((product) => product.id === productId ? {
        ...product, ...form, pisAliquotaPorcentual: form.pisAliquotaPorcentual ? Number(form.pisAliquotaPorcentual) : undefined,
        cofinsAliquotaPorcentual: form.cofinsAliquotaPorcentual ? Number(form.cofinsAliquotaPorcentual) : undefined
      } : product));
      setSaved((count) => count + 1);
      return true;
    }} />
  </main>;
}

createRoot(document.getElementById("root")!).render(<Preview />);
