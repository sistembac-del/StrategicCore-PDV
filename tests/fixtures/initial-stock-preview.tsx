import React, { useState } from "react";
import { createRoot } from "react-dom/client";
import { ProductsModule } from "../../src/App";
import "../../src/styles/coreflow.css";

function Preview() {
  const [attempts, setAttempts] = useState(0);
  const [savedStock, setSavedStock] = useState<number | null>(null);

  return <main className="workspace" style={{ maxWidth: 1320, margin: "0 auto", padding: 24 }}>
    <h1>Entrada de Notas</h1>
    <span aria-label="Tentativas simuladas">{attempts}</span>
    <span aria-label="Saldo salvo">{savedStock ?? "-"}</span>
    <ProductsModule
      products={[]}
      empresaId="11111111-1111-4111-8111-111111111111"
      empresaCnpj="12345678000123"
      receivedTokenConfigured={false}
      canManage
      blockReason={null}
      licenseMessage=""
      onImportInvoiceProducts={() => undefined}
      onCreateProduct={async (input) => {
        setAttempts((value) => value + 1);
        await new Promise((resolve) => setTimeout(resolve, 100));
        if (attempts === 0) return false;
        setSavedStock(input.estoqueAtual);
        return true;
      }}
    />
  </main>;
}

createRoot(document.getElementById("root")!).render(<Preview />);
