import { handleOptions, jsonResponse } from "../_shared/cors.ts";
import { focusCredentialConfigured } from "../_shared/focus.ts";
import { assertCompanyRole, createServiceClient, getAuthenticatedUser } from "../_shared/supabase.ts";

Deno.serve(async (request) => {
  const options = handleOptions(request);
  if (options) return options;

  try {
    const { empresa_id } = await request.json();
    if (!empresa_id) return jsonResponse({ error: "empresa_id e obrigatorio." }, 400);

    const user = await getAuthenticatedUser(request);
    const service = createServiceClient();
    await assertCompanyRole(service, user.id, empresa_id, ["admin", "gerente", "operador", "visualizador"]);

    const [configured, receivedConfigured] = await Promise.all([
      focusCredentialConfigured(service, empresa_id, "homologacao"),
      focusCredentialConfigured(service, empresa_id, "producao")
    ]);
    const status = {
      provider: "focus",
      configured,
      base_url_configured: true,
      api_key_configured: configured,
      received_token_configured: receivedConfigured,
      base_url_host: "homologacao.focusnfe.com.br",
      auth_header: "Authorization",
      endpoints: { emitir: "/v2/nfce", cancelar: "/v2/nfce/{ref}", consultar: "/v2/nfce/{ref}" },
      timeout_ms: 30000,
      health_check_configured: false,
      vault_ready: Boolean(Deno.env.get("FISCAL_ENCRYPTION_KEY"))
    };
    return jsonResponse({ data: status });
  } catch (error) {
    return jsonResponse({ error: error instanceof Error ? error.message : "Erro inesperado." }, 500);
  }
});
