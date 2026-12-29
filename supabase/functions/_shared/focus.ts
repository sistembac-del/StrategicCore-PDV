import type { FiscalApiResult } from "./fiscal.ts";
import { openFiscalPassword } from "./fiscal-secrets.ts";
import type { createServiceClient } from "./supabase.ts";

export type FocusEnvironment = "homologacao" | "producao";
type Service = ReturnType<typeof createServiceClient>;

const HOSTS: Record<FocusEnvironment, string> = {
  homologacao: "https://homologacao.focusnfe.com.br",
  producao: "https://api.focusnfe.com.br"
};

export class FocusHttpError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export async function focusCredentialConfigured(service: Service, empresaId: string, ambiente: FocusEnvironment) {
  const { data, error } = await service.from("fiscal_provider_credentials")
    .select("empresa_id").eq("empresa_id", empresaId).eq("ambiente", ambiente)
    .eq("provider", "focus").maybeSingle();
  if (error) throw error;
  return Boolean(data);
}

export async function getFocusClient(service: Service, empresaId: string, ambiente: FocusEnvironment, purpose: "emissao" | "recebimento" = "emissao") {
  if (ambiente === "producao" && purpose === "emissao" && Deno.env.get("FOCUS_PRODUCTION_ENABLED") !== "true") {
    throw new Error("Emissão em produção bloqueada até a validação fiscal e ativação explícita do backend.");
  }
  const { data, error } = await service.from("fiscal_provider_credentials")
    .select("token_ciphertext").eq("empresa_id", empresaId).eq("ambiente", ambiente)
    .eq("provider", "focus").maybeSingle();
  if (error) throw error;
  if (!data) throw new Error("Token da API Focus não configurado para esta empresa e ambiente.");
  const key = Deno.env.get("FISCAL_ENCRYPTION_KEY");
  if (!key) throw new Error("Cofre fiscal não configurado no backend.");
  const token = await openFiscalPassword(data.token_ciphertext, `${empresaId}:focus:${ambiente}`, key);
  return new FocusClient(HOSTS[ambiente], token);
}

export class FocusClient {
  constructor(readonly baseUrl: string, private readonly token: string) {
    if (!Object.values(HOSTS).includes(baseUrl)) throw new Error("Host Focus inválido.");
  }

  async request(method: "GET" | "POST" | "DELETE", path: string, body?: unknown): Promise<Record<string, any>> {
    const response = await this.fetch(path, { method, body: body === undefined ? undefined : JSON.stringify(body) });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const errors = Array.isArray(data.erros) ? data.erros.map((entry: any) => entry?.mensagem).filter(Boolean).join("; ") : "";
      const message = String(errors || data.mensagem || data.message || data.erro || "Falha na API Focus NFe.").slice(0, 500);
      throw new FocusHttpError(message, response.status);
    }
    return data;
  }

  async download(path: string, accept = "application/json"): Promise<{ bytes: Uint8Array; contentType: string }> {
    if (!path.startsWith("/") || path.startsWith("//") || path.includes("..") || path.includes("\\")) {
      throw new Error("Caminho de arquivo fiscal inválido.");
    }
    const response = await this.fetch(path, { method: "GET" }, accept);
    if (!response.ok) throw new Error("Arquivo fiscal ainda não disponível na Focus.");
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.length > 8_000_000) throw new Error("Arquivo fiscal excede o limite seguro.");
    return { bytes, contentType: response.headers.get("content-type")?.split(";")[0] ?? "application/octet-stream" };
  }

  private async fetch(path: string, init: RequestInit, accept = "application/json") {
    if (!path.startsWith("/") || path.startsWith("//") || path.includes("\\")) throw new Error("Caminho Focus inválido.");
    const url = new URL(path, this.baseUrl);
    if (url.origin !== this.baseUrl) throw new Error("Host Focus inválido.");
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 30000);
    try {
      return await fetch(url, {
        ...init,
        headers: {
          Authorization: `Basic ${btoa(`${this.token}:`)}`,
          Accept: accept,
          ...(init.body ? { "Content-Type": "application/json" } : {})
        },
        redirect: "error",
        signal: controller.signal
      });
    } finally {
      clearTimeout(timeout);
    }
  }
}

export function focusReference(documentId: string) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(documentId)) throw new Error("ID de documento fiscal inválido.");
  return `coreflow${documentId.replaceAll("-", "")}`;
}

export function normalizeFocusResult(data: Record<string, any>): FiscalApiResult & { xmlUrl?: string; danfeUrl?: string } {
  const status: Record<string, FiscalApiResult["status"]> = {
    autorizado: "AUTORIZADA",
    erro_autorizacao: "REJEITADA",
    denegado: "REJEITADA",
    processando_autorizacao: "ENVIANDO",
    cancelado: "CANCELADA"
  };
  const mapped = status[String(data.status ?? "").toLowerCase()];
  if (!mapped) throw new Error("Status Focus desconhecido. Consulte a NFC-e antes de reenviar.");
  return {
    status: mapped,
    numero: data.numero,
    serie: data.serie,
    chave_acesso: String(data.chave_nfe ?? "").replace(/^NFe/, "") || undefined,
    protocolo: mapped === "CANCELADA" ? undefined : data.numero_protocolo ?? data.protocolo_nota_fiscal?.numero_protocolo,
    motivo_rejeicao: mapped === "REJEITADA" ? String(data.mensagem_sefaz ?? "NFC-e rejeitada pela SEFAZ.") : undefined,
    qr_code: data.qrcode_url,
    protocolo_cancelamento: data.numero_protocolo_cancelamento ?? data.protocolo_cancelamento ?? (mapped === "CANCELADA" ? data.numero_protocolo : undefined),
    xmlUrl: data.caminho_xml_nota_fiscal,
    danfeUrl: data.caminho_danfe
  };
}

const PAYMENT_CODES: Record<string, string> = {
  DINHEIRO: "01", PIX: "20", CARTAO_CREDITO: "03", CARTAO_DEBITO: "04", OUTROS: "99"
};

export function buildFocusNfcePayload(
  venda: Record<string, any>, itens: Array<Record<string, any>>,
  products: Map<string, Record<string, any>>
) {
  const company = venda.empresas;
  if (!/^\d{14}$/.test(String(company?.cnpj ?? "").replace(/\D/g, ""))) throw new Error("CNPJ emitente inválido.");
  if (!itens.length || !Number.isFinite(Number(venda.total)) || Number(venda.total) <= 0) throw new Error("Venda fiscal inválida.");
  const paymentCode = PAYMENT_CODES[venda.forma_pagamento];
  if (!paymentCode) throw new Error("Forma de pagamento fiscal não suportada.");
  const subtotalCents = Math.round(Number(venda.subtotal) * 100);
  const totalCents = Math.round(Number(venda.total) * 100);
  const generalDiscountCents = Math.round(Number(venda.desconto_total) * 100);
  if (subtotalCents - generalDiscountCents !== totalCents || totalCents <= 0) throw new Error("Totais da venda divergentes.");
  const sorted = [...itens].sort((a, b) => String(a.id).localeCompare(String(b.id)));
  if (sorted.reduce((sum, item) => sum + Math.round(Number(item.total) * 100), 0) !== subtotalCents) {
    throw new Error("Itens não conferem com o subtotal da venda.");
  }
  let allocated = 0;
  const mappedItems = sorted.map((item, index) => {
    const product = products.get(String(item.produto_id));
    if (!product || product.empresa_id !== venda.empresa_id) throw new Error("Produto fiscal não pertence à empresa.");
    const ncm = String(item.ncm ?? "").replace(/\D/g, "");
    const cfop = String(item.cfop ?? "").replace(/\D/g, "");
    const taxCode = String(item.csosn || item.cst || "").replace(/\D/g, "");
    const pisCode = String(item.pis_situacao_tributaria ?? "").replace(/\D/g, "");
    const cofinsCode = String(item.cofins_situacao_tributaria ?? "").replace(/\D/g, "");
    const origin = String(item.origem ?? "");
    const unit = String(item.unidade_comercial_fiscal ?? "").trim().toUpperCase();
    if (!/^\d{8}$/.test(ncm) || !/^5\d{3}$/.test(cfop) || !/^\d{2,3}$/.test(taxCode) || !/^[0-8]$/.test(origin) || !/^[A-Z0-9]{1,6}$/.test(unit)) {
      throw new Error(`Dados fiscais incompletos para ${String(item.descricao).slice(0, 80)}.`);
    }
    if (!/^\d{2}$/.test(pisCode) || !/^\d{2}$/.test(cofinsCode)) {
      throw new Error(`CST de PIS e COFINS ausentes no item da venda ${String(item.descricao).slice(0, 80)}. Revise o snapshot fiscal antes de emitir.`);
    }
    if ([pisCode, cofinsCode].some((code) => ["01", "02", "03"].includes(code))) {
      throw new Error(`PIS/COFINS tributado para ${String(item.descricao).slice(0, 80)} exige cálculo fiscal de base e valor, ainda não habilitado.`);
    }
    const qty = Number(item.quantidade);
    const price = Number(item.valor_unitario);
    const grossCents = Math.round(qty * price * 100);
    const netCents = Math.round(Number(item.total) * 100);
    if (!Number.isFinite(qty) || qty <= 0 || !Number.isFinite(price) || price <= 0 || netCents < 0 || netCents > grossCents) {
      throw new Error("Quantidade, preço ou desconto fiscal inválido.");
    }
    const extra = index === sorted.length - 1
      ? generalDiscountCents - allocated
      : Math.floor(generalDiscountCents * netCents / subtotalCents);
    allocated += extra;
    const itemDiscountCents = grossCents - netCents + extra;
    return {
      numero_item: String(index + 1), codigo_produto: String(item.codigo).slice(0, 60),
      descricao: index === 0 ? "NOTA FISCAL EMITIDA EM AMBIENTE DE HOMOLOGACAO - SEM VALOR FISCAL" : String(item.descricao).slice(0, 120),
      codigo_ncm: ncm, cfop, unidade_comercial: unit,
      quantidade_comercial: String(qty), valor_unitario_comercial: String(price),
      valor_bruto: (grossCents / 100).toFixed(2),
      ...(itemDiscountCents ? { valor_desconto: (itemDiscountCents / 100).toFixed(2) } : {}),
      icms_origem: origin, icms_situacao_tributaria: taxCode,
      pis_situacao_tributaria: pisCode, cofins_situacao_tributaria: cofinsCode,
      ...(item.cest ? { cest: String(item.cest).replace(/\D/g, "") } : {})
    };
  });
  const cpf = String(venda.cliente_cpf ?? "").replace(/\D/g, "");
  if (cpf && !/^\d{11}$/.test(cpf)) throw new Error("CPF do consumidor inválido para NFC-e.");
  return {
    natureza_operacao: "VENDA AO CONSUMIDOR", data_emissao: new Date().toISOString(),
    tipo_documento: "1", local_destino: "1", finalidade_emissao: "1",
    consumidor_final: "1", presenca_comprador: "1", modalidade_frete: "9",
    cnpj_emitente: String(company.cnpj).replace(/\D/g, ""),
    ...(cpf ? { cpf_destinatario: cpf } : {}),
    valor_produtos: (sorted.reduce((sum, item) => sum + Math.round(Number(item.quantidade) * Number(item.valor_unitario) * 100), 0) / 100).toFixed(2),
    valor_desconto: ((sorted.reduce((sum, item) => sum + Math.round(Number(item.quantidade) * Number(item.valor_unitario) * 100), 0) - totalCents) / 100).toFixed(2),
    valor_total: (totalCents / 100).toFixed(2),
    items: mappedItems,
    formas_pagamento: [{ forma_pagamento: paymentCode, valor_pagamento: (totalCents / 100).toFixed(2), ...(paymentCode === "99" ? { descricao_pagamento: "Outros" } : {}) }]
  };
}
