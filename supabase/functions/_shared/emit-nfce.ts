import { makeFiscalStoragePath, validateFiscalItems } from "./fiscal.ts";
import { buildFocusNfcePayload, focusReference, getFocusClient, normalizeFocusResult } from "./focus.ts";
import type { FocusClient } from "./focus.ts";
import { assertSaleAccess, createServiceClient } from "./supabase.ts";
import type { User } from "https://esm.sh/@supabase/supabase-js@2.102.0";

type Service = ReturnType<typeof createServiceClient>;
type FocusResult = ReturnType<typeof normalizeFocusResult>;

export async function emitNfceForSale(service: Service, user: User, vendaId: string) {
  const { data: venda, error: vendaError } = await service.from("vendas")
    .select("*, empresas(*)").eq("id", vendaId).maybeSingle();
  if (vendaError) throw vendaError;
  if (!venda) throw new Error("Venda não encontrada.");
  await assertSaleAccess(service, user.id, venda.empresa_id, vendaId, ["admin", "gerente", "operador"], "nfce");
  if (venda.status_venda !== "FINALIZADA") throw new Error("Somente vendas finalizadas podem emitir NFC-e.");

  const { data: existingDocument, error: existingError } = await service.from("documentos_fiscais")
    .select("*").eq("empresa_id", venda.empresa_id).eq("venda_id", vendaId).eq("modelo", "65").maybeSingle();
  if (existingError) throw existingError;
  if (existingDocument?.status === "AUTORIZADA") return { document: existingDocument, idempotent: true };
  if (existingDocument && (existingDocument.chave_acesso || existingDocument.protocolo
    || existingDocument.autorizado_em || existingDocument.xml_path || existingDocument.danfe_path)) {
    throw new Error("Documento fiscal com chave, protocolo ou arquivo registrado. Consulte e reconcilie antes de reenviar.");
  }
  const canSend = (status: string) => ["NAO_EMITIDA", "REJEITADA"].includes(status);
  if (!canSend(venda.status_fiscal) || (existingDocument && !canSend(existingDocument.status))) {
    throw new Error("Esta NFC-e não permite emissão. Consulte o status no histórico fiscal.");
  }

  const { data: config, error: configError } = await service.from("configuracoes_fiscais")
    .select("ambiente, ativo").eq("empresa_id", venda.empresa_id).eq("ativo", true).maybeSingle();
  if (configError) throw configError;
  if (!config || config.ambiente !== "homologacao") {
    throw new Error("Configure a empresa em homologação. Produção permanece bloqueada.");
  }
  const client = await getFocusClient(service, venda.empresa_id, "homologacao");

  const { error: draftError } = await service.from("documentos_fiscais").upsert({
    empresa_id: venda.empresa_id, venda_id: vendaId, modelo: "65", status: "NAO_EMITIDA"
  }, { onConflict: "empresa_id,venda_id,modelo", ignoreDuplicates: true });
  if (draftError) throw draftError;
  const { data: document, error: documentError } = await service.from("documentos_fiscais")
    .update({ status: "ENVIANDO", motivo_rejeicao: null })
    .eq("empresa_id", venda.empresa_id).eq("venda_id", vendaId).eq("modelo", "65")
    .in("status", ["NAO_EMITIDA", "REJEITADA"]).select().maybeSingle();
  if (documentError) throw documentError;
  if (!document) throw new Error("NFC-e já enviada por outra solicitação. Consulte o histórico fiscal.");
  const { data: claimedSale, error: sendingError } = await service.from("vendas")
    .update({ status_fiscal: "ENVIANDO" })
    .eq("id", vendaId).eq("empresa_id", venda.empresa_id).eq("status_venda", "FINALIZADA")
    .in("status_fiscal", ["NAO_EMITIDA", "REJEITADA"]).select("id").maybeSingle();
  if (sendingError || !claimedSale) {
    const { error: resetError } = await service.from("documentos_fiscais")
      .update({ status: existingDocument?.status ?? "NAO_EMITIDA" })
      .eq("id", document.id).eq("status", "ENVIANDO");
    if (resetError) throw new Error("Não foi possível liberar a NFC-e. Consulte o histórico antes de tentar novamente.");
    if (sendingError) throw sendingError;
    throw new Error("Venda mudou antes da emissão. Atualize o histórico fiscal.");
  }

  let payload: ReturnType<typeof buildFocusNfcePayload>;
  try {
    const { data: itens, error: itensError } = await service.from("venda_itens").select("*").eq("venda_id", vendaId);
    if (itensError) throw itensError;
    if (!itens?.length) throw new Error("Venda sem itens.");
    validateFiscalItems(itens);
    const productIds = itens.map((item) => item.produto_id).filter(Boolean);
    if (productIds.length !== itens.length) throw new Error("Venda com produto fiscal não identificado.");
    const { data: products, error: productsError } = await service.from("produtos").select("*")
      .eq("empresa_id", venda.empresa_id).in("id", productIds);
    if (productsError) throw productsError;
    payload = buildFocusNfcePayload(venda, itens, new Map((products ?? []).map((product) => [product.id, product])));
  } catch (error) {
    const { error: documentResetError } = await service.from("documentos_fiscais")
      .update({ status: existingDocument?.status ?? "NAO_EMITIDA" })
      .eq("id", document.id).eq("status", "ENVIANDO");
    const { error: saleResetError } = await service.from("vendas")
      .update({ status_fiscal: venda.status_fiscal })
      .eq("id", vendaId).eq("empresa_id", venda.empresa_id).eq("status_fiscal", "ENVIANDO");
    if (documentResetError || saleResetError) {
      throw new Error("Falha na pré-validação e na liberação da NFC-e. Consulte o histórico antes de tentar novamente.");
    }
    throw error;
  }

  const ref = focusReference(document.id);
  let result: FocusResult;
  try {
    const response = await client.request("POST", `/v2/nfce?ref=${ref}&completa=1`, payload);
    result = normalizeFocusResult(response);
    if (result.status === "AUTORIZADA" && (!/^\d{44}$/.test(result.chave_acesso ?? "") || !result.protocolo)) {
      result = normalizeFocusResult(await client.request("GET", `/v2/nfce/${ref}?completa=1`));
    }
  } catch (error) {
    // HTTP validation, duplicate references and transport timeouts all require reconciliation.
    // Only an explicit Focus fiscal status may mark the note rejected.
    throw error;
  }
  const updated = await persistFocusResult(service, client, document, result);
  return { document: updated, idempotent: false };
}

export async function persistFocusResult(service: Service, client: FocusClient, document: Record<string, any>, result: FocusResult) {
  if (result.status === "AUTORIZADA" && (!/^\d{44}$/.test(result.chave_acesso ?? "") || !result.protocolo)) {
    throw new Error("Focus confirmou autorização sem chave ou protocolo. Consulte a nota antes de reenviar.");
  }
  const { data: updated, error } = await service.from("documentos_fiscais").update({
    status: result.status,
    numero: result.numero ?? document.numero,
    serie: result.serie ?? document.serie,
    chave_acesso: result.chave_acesso ?? document.chave_acesso,
    protocolo: result.protocolo ?? document.protocolo,
    motivo_rejeicao: result.motivo_rejeicao ?? null,
    qr_code: result.qr_code ?? document.qr_code,
    autorizado_em: result.status === "AUTORIZADA" ? (document.autorizado_em ?? new Date().toISOString()) : document.autorizado_em,
    protocolo_cancelamento: result.protocolo_cancelamento ?? document.protocolo_cancelamento,
    cancelado_em: result.status === "CANCELADA" ? (document.cancelado_em ?? new Date().toISOString()) : document.cancelado_em
  }).eq("id", document.id).eq("empresa_id", document.empresa_id).select().single();
  if (error) throw error;
  const { error: saleError } = await service.from("vendas").update({ status_fiscal: result.status })
    .eq("id", document.venda_id).eq("empresa_id", document.empresa_id);
  if (saleError) throw saleError;

  if (result.status === "AUTORIZADA") {
    const paths: Record<string, string> = {};
    for (const [providerPath, name, field] of [
      [result.xmlUrl, "nfce.xml", "xml_path"],
      [result.danfeUrl, "danfe.html", "danfe_path"]
    ] as const) {
      if (!providerPath) continue;
      try {
        const file = await client.download(providerPath);
        const path = makeFiscalStoragePath(document.empresa_id, document.venda_id, name);
        const { error: storageError } = await service.storage.from("documentos-fiscais").upload(path, file.bytes, {
          contentType: file.contentType, upsert: true
        });
        if (storageError) throw storageError;
        paths[field] = path;
      } catch {
        // Authorization stays recorded when a provider file is temporarily unavailable.
      }
    }
    if (Object.keys(paths).length) {
      const { data: withFiles, error: filesError } = await service.from("documentos_fiscais")
        .update(paths).eq("id", document.id).select().single();
      if (!filesError) return withFiles;
    }
  }
  return updated;
}
