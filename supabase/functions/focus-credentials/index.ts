import { handleOptions, jsonResponse } from "../_shared/cors.ts";
import { sealFiscalPassword } from "../_shared/fiscal-secrets.ts";
import { assertCompanyRole, createServiceClient, getAuthenticatedUser } from "../_shared/supabase.ts";

Deno.serve(async (request) => {
  const options = handleOptions(request);
  if (options) return options;
  if (request.method !== "POST") return jsonResponse({ error: "Método não permitido." }, 405);

  try {
    const user = await getAuthenticatedUser(request);
    const { empresa_id, ambiente, token } = await request.json();
    if (!empresa_id || !["homologacao", "producao"].includes(ambiente) || typeof token !== "string" || !/^[A-Za-z0-9]{16,256}$/.test(token)) {
      return jsonResponse({ error: "Informe o token Focus válido, o ambiente e a empresa." }, 400);
    }
    const service = createServiceClient();
    await assertCompanyRole(service, user.id, empresa_id, ["admin"], "fiscal");
    const key = Deno.env.get("FISCAL_ENCRYPTION_KEY");
    if (!key) throw new Error("Cofre fiscal não configurado no backend.");
    const tokenCiphertext = await sealFiscalPassword(token, `${empresa_id}:focus:${ambiente}`, key);
    const { error } = await service.from("fiscal_provider_credentials").upsert({
      empresa_id, ambiente, provider: "focus", token_ciphertext: tokenCiphertext,
      updated_at: new Date().toISOString()
    }, { onConflict: "empresa_id,ambiente" });
    if (error) throw error;
    return jsonResponse({ data: { configured: true, ambiente } });
  } catch (error) {
    return jsonResponse({ error: error instanceof Error ? error.message : "Erro inesperado." }, 500);
  }
});
