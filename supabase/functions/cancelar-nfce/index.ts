import { handleOptions, jsonResponse } from "../_shared/cors.ts";
import { persistFocusResult } from "../_shared/emit-nfce.ts";
import { focusReference, getFocusClient, normalizeFocusResult } from "../_shared/focus.ts";
import { assertCompanyRole, createServiceClient, getAuthenticatedUser } from "../_shared/supabase.ts";

Deno.serve(async (request) => {
  const options = handleOptions(request);
  if (options) return options;
  if (request.method !== "POST") return jsonResponse({ error: "Método não permitido." }, 405);

  try {
    const { documento_fiscal_id, motivo } = await request.json();
    if (!documento_fiscal_id) return jsonResponse({ error: "documento_fiscal_id é obrigatório." }, 400);
    const justificativa = String(motivo ?? "").trim();
    if (justificativa.length < 15 || justificativa.length > 255) {
      return jsonResponse({ error: "O motivo deve ter entre 15 e 255 caracteres." }, 400);
    }
    const user = await getAuthenticatedUser(request);
    const service = createServiceClient();
    const { data: document, error } = await service.from("documentos_fiscais")
      .select("*").eq("id", documento_fiscal_id).maybeSingle();
    if (error) throw error;
    if (!document) return jsonResponse({ error: "Documento fiscal não encontrado." }, 404);
    await assertCompanyRole(service, user.id, document.empresa_id, ["admin", "gerente"], "nfce");
    if (document.status !== "AUTORIZADA") return jsonResponse({ error: "Somente NFC-e autorizada pode ser cancelada." }, 422);
    const client = await getFocusClient(service, document.empresa_id, "homologacao");
    const { data: claimed, error: claimError } = await service.from("documentos_fiscais")
      .update({ status: "ENVIANDO" }).eq("id", document.id).eq("empresa_id", document.empresa_id)
      .eq("status", "AUTORIZADA").select().maybeSingle();
    if (claimError) throw claimError;
    if (!claimed) return jsonResponse({ error: "Cancelamento já iniciado. Consulte o status." }, 409);
    const result = normalizeFocusResult(await client.request("DELETE", `/v2/nfce/${focusReference(document.id)}`, { justificativa }));
    if (result.status !== "CANCELADA" || !result.protocolo_cancelamento) {
      throw new Error("Cancelamento não confirmado. Consulte o status da NFC-e.");
    }
    const updated = await persistFocusResult(service, client, claimed, result);
    return jsonResponse({ data: updated });
  } catch (error) {
    return jsonResponse({ error: error instanceof Error ? error.message : "Erro inesperado." }, 500);
  }
});
