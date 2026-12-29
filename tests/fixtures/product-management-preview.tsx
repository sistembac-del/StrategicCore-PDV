import React, { useState } from "react";
import { createRoot } from "react-dom/client";
import { ProductEditDialog, StockEntryDialog, StockModule } from "../../src/App";
import type { Product } from "../../src/types";
import "../../src/styles/coreflow.css";

const seed: Product = {
  id: "test-product", codigo: "138508", codigoBarras: "7909141103577",
  descricao: "OC.CL.3449.5702 OCULOS DE SOL WZ, DEGRADE MARROM, MARROM",
  categoria: "", marca: "", precoCusto: 0, precoVenda: 199.98, margem: 0,
  estoqueAtual: 0, estoqueMinimo: 0, unidade: "UN", ncm: "90041000", cest: "",
  cfop: "5102", origem: "2", csosn: "102", cst: "", ativo: true
};

function Preview() {
  const [product, setProduct] = useState(seed);
  const [dialog, setDialog] = useState<"edit" | "stock" | null>(null);
  return <main className="workspace" style={{ maxWidth: 1320, margin: "0 auto", padding: 24 }}>
    <h1>Estoque</h1>
    <StockModule products={[product]} canEditProduct canStockEntry
      onEditProduct={() => setDialog("edit")} onStockEntry={() => setDialog("stock")} />
    {dialog === "edit" && <ProductEditDialog product={product} onClose={() => setDialog(null)}
      onSave={async (input) => { setProduct((current) => ({ ...current, ...input })); setDialog(null); return true; }} />}
    {dialog === "stock" && <StockEntryDialog product={product} onClose={() => setDialog(null)}
      onSave={async (input) => {
        setProduct((current) => ({ ...current, estoqueAtual: current.estoqueAtual + input.quantidade }));
        setDialog(null);
        return true;
      }} />}
  </main>;
}

createRoot(document.getElementById("root")!).render(<Preview />);
