import { handleOptions, jsonResponse } from "../_shared/cors.ts";
import { requireSuperAdmin } from "../_shared/admin.ts";

const PAGE_SIZE = 50;

Deno.serve(async (request) => {
  const options = handleOptions(request);
  if (options) return options;
  if (request.method !== "POST") return jsonResponse({ error: "Método não permitido." }, 405);

  try {
    const { service } = await requireSuperAdmin(request, ["owner", "admin"]);
    const { page: rawPage, empresa_id: empresaId } = await request.json();
    const page = Number(rawPage ?? 1);
    if (!Number.isSafeInteger(page) || page < 1) return jsonResponse({ error: "Página inválida." }, 400);

    if (empresaId !== undefined) {
      if (typeof empresaId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(empresaId)) {
        return jsonResponse({ error: "Empresa inválida." }, 400);
      }
      const { data: links, count, error: linksError } = await service.from("usuarios_empresas")
        .select("id, user_id, empresa_id, perfil, ativo, permissoes_negadas, empresas(nome_fantasia)", { count: "exact" })
        .eq("empresa_id", empresaId).order("created_at", { ascending: false })
        .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
      if (linksError) throw linksError;
      const accounts = await Promise.all((links ?? []).map(async (link) => {
        const { data, error } = await service.auth.admin.getUserById(link.user_id);
        if (error) throw error;
        const user = data.user;
        const company = Array.isArray(link.empresas) ? link.empresas[0] : link.empresas;
        return {
          id: link.user_id,
          email: user?.email ?? null,
          name: typeof user?.user_metadata?.name === "string" ? user.user_metadata.name.slice(0, 120) : null,
          createdAt: user?.created_at ?? null,
          emailConfirmed: Boolean(user?.email_confirmed_at),
          lastSignInAt: user?.last_sign_in_at ?? null,
          superAdminRole: null,
          superAdminCargo: null,
          companies: [{
            linkId: link.id, empresaId: link.empresa_id,
            empresaNome: company?.nome_fantasia ?? "Empresa",
            perfil: link.perfil, ativo: link.ativo, permissoesNegadas: link.permissoes_negadas ?? []
          }]
        };
      }));
      return jsonResponse({ data: { accounts, page, total: count ?? 0, pageSize: PAGE_SIZE } });
    }

    const { data: authPage, error: authError } = await service.auth.admin.listUsers({ page, perPage: PAGE_SIZE });
    if (authError) throw authError;
    const ids = authPage.users.map((user) => user.id);
    if (!ids.length) return jsonResponse({ data: { accounts: [], page, total: authPage.total ?? 0, pageSize: PAGE_SIZE } });

    const [linksResult, adminsResult] = await Promise.all([
      service.from("usuarios_empresas")
        .select("id, user_id, empresa_id, perfil, ativo, permissoes_negadas, empresas(nome_fantasia)")
        .in("user_id", ids),
      service.from("super_admins")
        .select("user_id, role, cargo, ativo")
        .in("user_id", ids)
    ]);
    if (linksResult.error) throw linksResult.error;
    if (adminsResult.error) throw adminsResult.error;

    const accounts = authPage.users.map((user) => {
      const admin = adminsResult.data?.find((row) => row.user_id === user.id);
      return {
        id: user.id,
        email: user.email ?? null,
        name: typeof user.user_metadata?.name === "string" ? user.user_metadata.name.slice(0, 120) : null,
        createdAt: user.created_at,
        emailConfirmed: Boolean(user.email_confirmed_at),
        lastSignInAt: user.last_sign_in_at ?? null,
        superAdminRole: admin?.ativo ? admin.role : null,
        superAdminCargo: admin?.ativo ? admin.cargo : null,
        companies: (linksResult.data ?? []).filter((row) => row.user_id === user.id).map((row) => {
          const company = Array.isArray(row.empresas) ? row.empresas[0] : row.empresas;
          return {
            linkId: row.id,
            empresaId: row.empresa_id,
            empresaNome: company?.nome_fantasia ?? "Empresa",
            perfil: row.perfil,
            ativo: row.ativo,
            permissoesNegadas: row.permissoes_negadas ?? []
          };
        })
      };
    });
    return jsonResponse({ data: { accounts, page, total: authPage.total ?? accounts.length, pageSize: PAGE_SIZE } });
  } catch (error) {
    return jsonResponse({ error: error instanceof Error ? error.message : "Erro inesperado." }, 500);
  }
});
