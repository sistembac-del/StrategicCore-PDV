import { handleOptions, jsonResponse } from "../_shared/cors.ts";
import { normalizeEmail, requireSuperAdmin } from "../_shared/admin.ts";

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

Deno.serve(async (request) => {
  const options = handleOptions(request);
  if (options) return options;
  if (request.method !== "POST") return jsonResponse({ error: "Método não permitido." }, 405);

  try {
    const { user, service } = await requireSuperAdmin(request, ["owner", "admin"]);
    const body = await request.json();
    if (body.action === "list") {
      const { data: links, error } = await service.from("contadores_empresas")
        .select("usuario_id, empresa_id, ativo, empresas(nome_fantasia, razao_social)")
        .order("updated_at", { ascending: false }).limit(2000);
      if (error) throw error;
      const ids = [...new Set((links ?? []).map((row) => row.usuario_id))];
      const accounts = await Promise.all(ids.map(async (id) => {
        const { data, error: userError } = await service.auth.admin.getUserById(id);
        if (userError) throw userError;
        return {
          id, email: data.user?.email ?? "", name: data.user?.user_metadata?.name ?? "",
          companies: (links ?? []).filter((row) => row.usuario_id === id && row.ativo).map((row) => ({
            empresaId: row.empresa_id,
            nome: (Array.isArray(row.empresas) ? row.empresas[0] : row.empresas)?.nome_fantasia
              ?? (Array.isArray(row.empresas) ? row.empresas[0] : row.empresas)?.razao_social ?? "Empresa"
          }))
        };
      }));
      return jsonResponse({ data: accounts });
    }
    if (body.action !== "save") return jsonResponse({ error: "Ação inválida." }, 400);

    const email = normalizeEmail(String(body.email ?? ""));
    const companyIds = body.company_ids;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254
      || !Array.isArray(companyIds) || companyIds.length > 100
      || companyIds.some((id) => typeof id !== "string" || !uuidPattern.test(id))
      || new Set(companyIds).size !== companyIds.length) {
      return jsonResponse({ error: "E-mail ou empresas inválidos." }, 400);
    }
    if (companyIds.length) {
      const { data: companies, error } = await service.from("empresas").select("id")
        .in("id", companyIds).eq("ativo", true);
      if (error) throw error;
      if ((companies ?? []).length !== companyIds.length) return jsonResponse({ error: "Uma empresa não existe ou está inativa." }, 400);
    }

    let accountId = "";
    for (let page = 1; page <= 100; page += 1) {
      const { data, error } = await service.auth.admin.listUsers({ page, perPage: 1000 });
      if (error) throw error;
      accountId = data.users.find((candidate) => candidate.email?.toLowerCase() === email)?.id ?? "";
      if (accountId || data.users.length < 1000) break;
    }
    let invited = false;
    if (accountId) {
      const [membership, superAdmin] = await Promise.all([
        service.from("usuarios_empresas").select("id").eq("user_id", accountId).limit(1),
        service.from("super_admins").select("user_id").eq("user_id", accountId).limit(1)
      ]);
      if (membership.error) throw membership.error;
      if (superAdmin.error) throw superAdmin.error;
      if (membership.data?.length || superAdmin.data?.length) {
        return jsonResponse({ error: "Use um e-mail exclusivo para o contador, separado de contas de funcionários e Core Admin." }, 400);
      }
    } else {
      if (!companyIds.length) return jsonResponse({ error: "Selecione ao menos uma empresa para convidar o contador." }, 400);
      const appUrl = new URL(Deno.env.get("CORE_APP_URL") ?? "https://coreflow-pdv.pages.dev");
      if (appUrl.protocol !== "https:" && appUrl.hostname !== "127.0.0.1" && appUrl.hostname !== "localhost") {
        throw new Error("CORE_APP_URL deve usar HTTPS.");
      }
      const { data, error } = await service.auth.admin.inviteUserByEmail(email, { redirectTo: appUrl.origin });
      if (error) throw error;
      if (!data.user) throw new Error("Convite não criou a conta do contador.");
      accountId = data.user.id;
      invited = true;
    }

    const { error: saveError } = await service.rpc("core_admin_definir_empresas_contador", {
      p_contador_id: accountId, p_empresas: companyIds, p_operador_id: user.id
    });
    if (saveError) throw saveError;
    return jsonResponse({ data: { id: accountId, email, invited, companyIds } });
  } catch (error) {
    return jsonResponse({ error: error instanceof Error ? error.message : "Erro inesperado." }, 500);
  }
});
