import { handleOptions, jsonResponse } from "../_shared/cors.ts";
import { assertCompanyRole, createServiceClient, getAuthenticatedUser } from "../_shared/supabase.ts";
import { assertPfxUpload, certificateSha256, sealFiscalPassword } from "../_shared/fiscal-secrets.ts";

const BUCKET = "certificados-fiscais";

Deno.serve(async (request) => {
  const options = handleOptions(request);
  if (options) return options;
  if (request.method !== "POST") return jsonResponse({ error: "Metodo nao permitido." }, 405);
  try {
    const user = await getAuthenticatedUser(request);
    const data = await request.formData();
    const empresaId = String(data.get("empresa_id") ?? "");
    const password = data.get("senha");
    const file = data.get("certificado");
    if (!/^[0-9a-f-]{36}$/i.test(empresaId) || typeof password !== "string" || !(file instanceof File)) {
      return jsonResponse({ error: "Empresa, certificado e senha sao obrigatorios." }, 400);
    }
    const service = createServiceClient();
    await assertCompanyRole(service, user.id, empresaId, ["admin"], "fiscal");
    const bytes = new Uint8Array(await file.arrayBuffer());
    assertPfxUpload(file.name, bytes);
    const encryptionKey = Deno.env.get("FISCAL_ENCRYPTION_KEY");
    if (!encryptionKey) return jsonResponse({ error: "Cofre fiscal ainda nao configurado no servidor." }, 503);
    const sealedPassword = await sealFiscalPassword(password, empresaId, encryptionKey);
    const hash = await certificateSha256(bytes);
    const path = `${empresaId}/certificados/${crypto.randomUUID()}.pfx`;
    const { error: uploadError } = await service.storage.from(BUCKET).upload(path, bytes, {
      contentType: "application/x-pkcs12", upsert: false
    });
    if (uploadError) throw uploadError;

    const { data: previous, error: readError } = await service.from("configuracoes_fiscais")
      .select("certificado_path").eq("empresa_id", empresaId).maybeSingle();
    if (readError) {
      await service.storage.from(BUCKET).remove([path]);
      throw readError;
    }
    const { data: settings, error: saveError } = await service.from("configuracoes_fiscais")
      .upsert({
        empresa_id: empresaId,
        certificado_path: path,
        certificado_senha_cifrada: sealedPassword,
        certificado_hash: hash,
        certificado_enviado: true,
        certificado_configurado: false
      }, { onConflict: "empresa_id" })
      .select("id, empresa_id, certificado_enviado, certificado_configurado")
      .single();
    if (saveError) {
      await service.storage.from(BUCKET).remove([path]);
      throw saveError;
    }
    if (previous?.certificado_path?.startsWith(`${empresaId}/certificados/`)) {
      await service.storage.from(BUCKET).remove([previous.certificado_path]);
    }
    return jsonResponse({ data: settings });
  } catch (error) {
    // Neither the certificate, password nor ciphertext may appear in responses.
    const safeMessage = error instanceof Error && /certificado|permissao|empresa|Cofre fiscal/i.test(error.message)
      ? error.message : "Nao foi possivel enviar o certificado. Verifique a configuracao fiscal.";
    return jsonResponse({ error: safeMessage }, 400);
  }
});
