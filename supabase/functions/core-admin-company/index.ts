import { handleOptions, jsonResponse } from "../_shared/cors.ts";
import { requireSuperAdmin } from "../_shared/admin.ts";

const fields = "id, razao_social, nome_fantasia, cnpj, inscricao_estadual, regime_tributario, uf, municipio";

Deno.serve(async (request) => {
  const options = handleOptions(request);
  if (options) return options;

  try {
    const { service } = await requireSuperAdmin(request, ["owner", "admin"]);
    const body = await request.json();
    const empresaId = String(body.empresa_id ?? "");
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(empresaId)) {
      return jsonResponse({ error: "Empresa inválida." }, 400);
    }

    if (body.action === "get") {
      const { data, error } = await service.from("empresas").select(fields).eq("id", empresaId).maybeSingle();
      if (error) throw error;
      return data ? jsonResponse({ data }) : jsonResponse({ error: "Empresa não encontrada." }, 404);
    }
    if (body.action !== "update") return jsonResponse({ error: "Ação inválida." }, 400);

    const razaoSocial = String(body.razao_social ?? "").trim();
    const nomeFantasia = String(body.nome_fantasia ?? "").trim();
    const inscricaoEstadual = String(body.inscricao_estadual ?? "").trim().toUpperCase();
    const regimeTributario = String(body.regime_tributario ?? "").trim();
    const uf = String(body.uf ?? "").trim().toUpperCase();
    const municipio = String(body.municipio ?? "").trim();
    if (!razaoSocial || !nomeFantasia || !municipio || !/^[A-Z]{2}$/.test(uf)) {
      return jsonResponse({ error: "Razão social, nome fantasia, UF e município são obrigatórios." }, 400);
    }
    if (!/^\d{2,14}$/.test(inscricaoEstadual) && inscricaoEstadual !== "ISENTO") {
      return jsonResponse({ error: "Informe a inscrição estadual ou ISENTO, somente se confirmado para a empresa." }, 400);
    }
    if (!["simples_nacional", "lucro_presumido", "lucro_real", "mei"].includes(regimeTributario)) {
      return jsonResponse({ error: "Regime tributário inválido." }, 400);
    }

    const { data, error } = await service.from("empresas").update({
      razao_social: razaoSocial,
      nome_fantasia: nomeFantasia,
      inscricao_estadual: inscricaoEstadual,
      regime_tributario: regimeTributario,
      uf,
      municipio
    }).eq("id", empresaId).select(fields).maybeSingle();
    if (error) throw error;
    return data ? jsonResponse({ data }) : jsonResponse({ error: "Empresa não encontrada." }, 404);
  } catch (error) {
    return jsonResponse({ error: error instanceof Error ? error.message : "Erro inesperado." }, 500);
  }
});
