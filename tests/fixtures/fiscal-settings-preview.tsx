import React, { useState } from "react";
import { createRoot } from "react-dom/client";
import { FiscalSettingsModule } from "../../src/App";
import type { FiscalApiStatus, FiscalSettings } from "../../src/lib/coreflowRepository";
import "../../src/styles/coreflow.css";

function Preview() {
  const [settings, setSettings] = useState<FiscalSettings | null>(null);
  const [tokenSaved, setTokenSaved] = useState(false);
  const [receivedTokenSaved, setReceivedTokenSaved] = useState(false);
  const [calls, setCalls] = useState(0);
  const apiStatus: FiscalApiStatus = {
    provider: "Focus NFe", configured: tokenSaved, baseUrlConfigured: true, apiKeyConfigured: tokenSaved,
    receivedTokenConfigured: receivedTokenSaved,
    authHeader: "", endpoints: { emitir: "", cancelar: "", consultar: "" }, baseUrlHost: "homologacao.focusnfe.com.br",
    timeoutMs: 30000, healthCheckConfigured: false, vaultReady: true
  };
  return <main style={{ maxWidth: 1280, margin: "0 auto", padding: 20 }}>
    <h1 style={{ fontSize: 24, margin: "0 0 20px" }}>Configurações Fiscais</h1>
    <span aria-label="Gravações simuladas" style={{ position: "absolute", left: -9999 }}>{calls}</span>
    <FiscalSettingsModule settings={settings} apiStatus={apiStatus} canManage
      onSave={(input) => {
        setSettings({ empresaId: "test-company", certificadoConfigurado: false, certificadoEnviado: false,
          cscConfigurado: false, ativo: true, ...input });
        setCalls((count) => count + 1);
      }}
      onSaveToken={async () => { setTokenSaved(true); setCalls((count) => count + 1); return true; }}
      onSaveReceivedToken={async () => { setReceivedTokenSaved(true); setCalls((count) => count + 1); return true; }} />
  </main>;
}

createRoot(document.getElementById("root")!).render(<Preview />);
