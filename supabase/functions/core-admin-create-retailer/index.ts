import { handleOptions, jsonResponse } from "../_shared/cors.ts";
import { normalizeEmail, requireSuperAdmin } from "../_shared/admin.ts";

Deno.serve(async (request) => {
  const options = handleOptions(request);
  if (options) return options;

  try {
    const { service } = await requireSuperAdmin(request, ["owner", "admin"]);
    const body = await request.json();

    const email = normalizeEmail(body.email ?? "");
    const password = body.password || crypto.randomUUID().slice(0, 12) + "Aa1!";
    const razaoSocial = String(body.razao_social ?? "").trim();
    const nomeFantasia = String(body.nome_fantasia ?? "").trim();
    const cnpj = String(body.cnpj ?? "").replace(/\D/g, "");
    const inscricaoEstadual = String(body.inscricao_estadual ?? "").trim().toUpperCase();
    const regimeTributario = String(body.regime_tributario ?? "").trim();
    const uf = String(body.uf ?? "").trim().toUpperCase();
    const municipio = String(body.municipio ?? "").trim();
    const dominio = String(body.dominio ?? "").trim().toLowerCase();
    const dominioStatus = String(body.dominio_status ?? "pendente").trim() || "pendente";

    if (!email || !razaoSocial || !nomeFantasia || !dominio || !municipio || !/^[A-Z]{2}$/.test(uf) || !/^\d{14}$/.test(cnpj)) {
      return jsonResponse({ error: "Informe e-mail, razão social, nome fantasia, CNPJ com 14 dígitos, UF, município e domínio." }, 400);
    }
    if (!/^\d{2,14}$/.test(inscricaoEstadual) && inscricaoEstadual !== "ISENTO") {
      return jsonResponse({ error: "Informe a inscrição estadual ou ISENTO, somente se confirmado para a empresa." }, 400);
    }
    if (!["simples_nacional", "lucro_presumido", "lucro_real", "mei"].includes(regimeTributario)) {
      return jsonResponse({ error: "Selecione o regime tributário confirmado para a empresa." }, 400);
    }
    if (!["ativo", "pendente", "validando_dns", "bloqueado"].includes(dominioStatus)) {
      return jsonResponse({ error: "Situação do domínio inválida." }, 400);
    }

    const { data: userData, error: userError } = await service.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { name: body.nome_admin ?? nomeFantasia }
    });

    if (userError) throw userError;
    if (!userData.user) throw new Error("Usuário não foi criado.");

    const { data: empresa, error: empresaError } = await service
      .from("empresas")
      .insert({
        razao_social: razaoSocial,
        nome_fantasia: nomeFantasia,
        cnpj,
        inscricao_estadual: inscricaoEstadual,
        regime_tributario: regimeTributario,
        uf,
        municipio,
        endereco: body.endereco ?? {},
        ativo: true
      })
      .select("id, nome_fantasia")
      .single();

    if (empresaError) throw empresaError;

    const { error: linkError } = await service.from("usuarios_empresas").insert({
      user_id: userData.user.id,
      empresa_id: empresa.id,
      perfil: "admin",
      ativo: true
    });

    if (linkError) throw linkError;

    const { error: domainError } = await service.from("empresa_dominios").upsert(
      {
        empresa_id: empresa.id,
        dominio,
        status: dominioStatus,
        observacao: "Criado junto com o revendedor/empresa."
      },
      { onConflict: "dominio" }
    );

    if (domainError) throw domainError;

    return jsonResponse({
      data: {
        empresa_id: empresa.id,
        user_id: userData.user.id,
        dominio,
        email,
        temporary_password: password
      }
    });
  } catch (error) {
    return jsonResponse({ error: error instanceof Error ? error.message : "Erro inesperado." }, 500);
  }
});
