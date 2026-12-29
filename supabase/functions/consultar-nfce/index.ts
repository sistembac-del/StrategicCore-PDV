import { handleOptions, jsonResponse } from "../_shared/cors.ts";
import { persistFocusResult } from "../_shared/emit-nfce.ts";
import { focusReference, getFocusClient, normalizeFocusResult } from "../_shared/focus.ts";
import { assertSaleAccess, createServiceClient, getAuthenticatedUser } from "../_shared/supabase.ts";

Deno.serve(async (request) => {
  const options = handleOptions(request);
  if (options) return options;
  if (request.method !== "POST") return jsonResponse({ error: "Método não permitido." }, 405);

  try {
    const { documento_fiscal_id } = await request.json();
    if (!documento_fiscal_id) return jsonResponse({ error: "documento_fiscal_id é obrigatório." }, 400);
    const user = await getAuthenticatedUser(request);
    const service = createServiceClient();
    const { data: document, error } = await service.from("documentos_fiscais")
      .select("*").eq("id", documento_fiscal_id).maybeSingle();
    if (error) throw error;
    if (!document) return jsonResponse({ error: "Documento fiscal não encontrado." }, 404);
    await assertSaleAccess(service, user.id, document.empresa_id, document.venda_id, ["admin", "gerente", "operador", "visualizador"]);
    const client = await getFocusClient(service, document.empresa_id, "homologacao");
    const result = normalizeFocusResult(await client.request("GET", `/v2/nfce/${focusReference(document.id)}?completa=1`));
    const updated = await persistFocusResult(service, client, document, result);
    return jsonResponse({ data: updated });
  } catch (error) {
    return jsonResponse({ error: error instanceof Error ? error.message : "Erro inesperado." }, 500);
  }
});
