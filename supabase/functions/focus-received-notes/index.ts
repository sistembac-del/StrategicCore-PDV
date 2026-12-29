import { handleOptions, jsonResponse } from "../_shared/cors.ts";
import { getFocusClient, FocusHttpError } from "../_shared/focus.ts";
import { assertReceivedNfeImportable, normalizeReceivedNfe } from "../_shared/received-nfes.ts";
import { assertCompanyRole, createServiceClient, getAuthenticatedUser } from "../_shared/supabase.ts";

Deno.serve(async (request) => {
  const options = handleOptions(request);
  if (options) return options;
  if (request.method !== "POST") return jsonResponse({ error: "Método não permitido." }, 405);

  try {
    const user = await getAuthenticatedUser(request);
    const body = await request.json();
    const empresaId = String(body.empresa_id ?? "");
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(empresaId)) {
      return jsonResponse({ error: "Empresa inválida." }, 400);
    }
    const service = createServiceClient();
    await assertCompanyRole(service, user.id, empresaId, ["admin", "gerente", "estoquista"], "products");
    const { data: company, error } = await service.from("empresas").select("cnpj").eq("id", empresaId).single();
    if (error || !company) throw new Error("Empresa não encontrada.");
    const cnpj = String(company.cnpj).replace(/\D/g, "");
    if (!/^\d{14}$/.test(cnpj)) throw new Error("CNPJ da empresa inválido.");
    const focus = await getFocusClient(service, empresaId, "producao", "recebimento");

    if (body.action === "list") {
      const versao = body.versao === undefined ? 0 : Number(body.versao);
      if (!Number.isSafeInteger(versao) || versao < 0) return jsonResponse({ error: "Versão de consulta inválida." }, 400);
      const result: unknown = await focus.request("GET", `/v2/nfes_recebidas?cnpj=${cnpj}&versao=${versao}`);
      if (!Array.isArray(result)) throw new Error("Resposta de NF-e recebidas inválida.");
      const notes = result.map((entry) => normalizeReceivedNfe(entry, cnpj)).filter((entry) => entry !== null);
      const maxVersion = notes.reduce((max, note) => Math.max(max, note.versao), versao);
      return jsonResponse({ data: { notes, nextVersion: result.length >= 100 && maxVersion > versao ? maxVersion : null } });
    }

    if (body.action === "lookup" || body.action === "xml") {
      const chave = String(body.chave ?? "");
      if (!/^\d{44}$/.test(chave)) return jsonResponse({ error: "Informe uma chave de NF-e com 44 dígitos." }, 400);
      const raw = await focus.request("GET", `/v2/nfes_recebidas/${chave}?cnpj=${cnpj}&completa=1`);
      if (String(raw.cnpj_destinatario ?? "").replace(/\D/g, "") !== cnpj) {
        throw new Error("NF-e não pertence ao CNPJ desta empresa.");
      }
      const note = normalizeReceivedNfe(raw, cnpj);
      if (body.action === "lookup") return jsonResponse({ data: { note } });
      assertReceivedNfeImportable(note, chave);
      const file = await focus.download(`/v2/nfes_recebidas/${chave}.xml`, "application/xml");
      if (!file.contentType.includes("xml")) throw new Error("A Focus não retornou um XML para esta nota.");
      return jsonResponse({ data: { xml: new TextDecoder().decode(file.bytes), note } });
    }

    return jsonResponse({ error: "Ação inválida." }, 400);
  } catch (error) {
    const message = error instanceof FocusHttpError && [401, 403].includes(error.status)
      ? "Token de produção inválido ou serviço de NF-e recebidas não habilitado na Focus."
      : error instanceof Error ? error.message : "Falha ao consultar NF-e recebidas.";
    return jsonResponse({ error: message }, error instanceof FocusHttpError ? error.status : 500);
  }
});
