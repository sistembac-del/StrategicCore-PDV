import React, { useState } from "react";
import { createRoot } from "react-dom/client";
import { ProductFiscalFields } from "../../src/components/ProductFiscalFields";
import { emptyFiscalFields } from "../../src/lib/fiscalCatalog";
import "../../src/styles/coreflow.css";

// Local fixture: never creates products, sales or fiscal documents.
function Preview() {
  const [form, setForm] = useState(emptyFiscalFields());
  const [saved, setSaved] = useState(false);
  return <main style={{ maxWidth: 620, margin: "0 auto", padding: 20 }}>
    <span className="eyebrow">CoreFlow PDV · Teste local</span>
    <h1 style={{ fontSize: 24 }}>Novo produto</h1>
    <form className="entity-form" onSubmit={(event) => { event.preventDefault(); setSaved(true); }}>
      <label>Descrição<input defaultValue="Camiseta de algodão" /></label>
      <ProductFiscalFields value={form} onChange={(patch) => { setForm((current) => ({ ...current, ...patch })); setSaved(false); }} />
      <button className="primary-button full" type="submit">Validar formulário de teste</button>
      {saved && <p role="status">Formulário válido. Nenhum dado gravado.</p>}
    </form>
  </main>;
}
createRoot(document.getElementById("root")!).render(<Preview />);
