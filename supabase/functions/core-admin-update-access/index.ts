import { handleOptions, jsonResponse } from "../_shared/cors.ts";
import { requireSuperAdmin } from "../_shared/admin.ts";

Deno.serve(async (request) => {
  const options = handleOptions(request);
  if (options) return options;

  try {
    const { service } = await requireSuperAdmin(request, ["owner", "admin"]);
    const { usuarios_empresas_id, perfil, ativo, permissoes_negadas } = await request.json();

    if (!usuarios_empresas_id) {
      return jsonResponse({ error: "usuarios_empresas_id é obrigatório." }, 400);
    }

    const patch: Record<string, unknown> = {};
    if (perfil) {
      if (!["admin", "gerente", "operador", "estoquista", "visualizador"].includes(perfil)) {
        return jsonResponse({ error: "Perfil inválido." }, 400);
      }
      patch.perfil = perfil;
      if (permissoes_negadas === undefined) patch.permissoes_negadas = [];
    }
    if (typeof ativo === "boolean") patch.ativo = ativo;
    if (permissoes_negadas !== undefined) {
      const allowed = ["sales", "products", "stock", "customers", "nfce", "fiscal", "users"];
      if (!Array.isArray(permissoes_negadas) || permissoes_negadas.length > allowed.length ||
        permissoes_negadas.some((item) => typeof item !== "string" || !allowed.includes(item)) ||
        new Set(permissoes_negadas).size !== permissoes_negadas.length) {
        return jsonResponse({ error: "Permissões individuais inválidas." }, 400);
      }
      patch.permissoes_negadas = permissoes_negadas;
    }
    if (!Object.keys(patch).length) return jsonResponse({ error: "Nenhuma alteração informada." }, 400);

    const { data, error } = await service
      .from("usuarios_empresas")
      .update(patch)
      .eq("id", usuarios_empresas_id)
      .select()
      .single();

    if (error) throw error;
    return jsonResponse({ data });
  } catch (error) {
    return jsonResponse({ error: error instanceof Error ? error.message : "Erro inesperado." }, 500);
  }
});
