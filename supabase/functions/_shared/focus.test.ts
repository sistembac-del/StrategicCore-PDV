import { afterEach, describe, expect, it, vi } from "vitest";
import { buildFocusNfcePayload, FocusClient, focusReference, normalizeFocusResult } from "./focus.ts";

afterEach(() => vi.unstubAllGlobals());

const venda = {
  empresa_id: "company-a", empresas: { cnpj: "65.132.087/0001-04" },
  subtotal: 100, desconto_total: 0, total: 100,
  forma_pagamento: "DINHEIRO"
};
const item = {
  id: "item-a", produto_id: "product-a", codigo: "123", descricao: "Camiseta",
  ncm: "61091000", cfop: "5102", csosn: "102", quantidade: 1,
  origem: "0", unidade_comercial_fiscal: "UN",
  pis_situacao_tributaria: "49", cofins_situacao_tributaria: "49",
  valor_unitario: 100, total: 100
};
const product = {
  id: "product-a", empresa_id: "company-a"
};

describe("Focus NFC-e adapter", () => {
  it("consulta NF-e recebidas com o token no Basic Auth", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify([{ chave_nfe: "1".repeat(44) }] )));
    vi.stubGlobal("fetch", fetchMock);
    const focus = new FocusClient("https://api.focusnfe.com.br", "test-token");
    const notes = await focus.request("GET", "/v2/nfes_recebidas?cnpj=12345678000123&versao=0");
    expect(Array.isArray(notes)).toBe(true);
    expect(String(fetchMock.mock.calls[0][0])).toContain("cnpj=12345678000123");
    expect((fetchMock.mock.calls[0][1] as RequestInit).headers).toMatchObject({
      Authorization: `Basic ${btoa("test-token:")}`, Accept: "application/json"
    });
  });

  it("baixa XML apenas do host Focus permitido", async () => {
    const fetchMock = vi.fn(async () => new Response("<nfeProc/>", { headers: { "content-type": "application/xml" } }));
    vi.stubGlobal("fetch", fetchMock);
    const focus = new FocusClient("https://api.focusnfe.com.br", "test-token");
    const file = await focus.download(`/v2/nfes_recebidas/${"1".repeat(44)}.xml`, "application/xml");
    expect(file.contentType).toBe("application/xml");
    expect((fetchMock.mock.calls[0][1] as RequestInit).headers).toMatchObject({ Accept: "application/xml" });
    await expect(focus.download("//evil.example/file.xml", "application/xml")).rejects.toThrow("inválido");
  });
  it("requires PIS and COFINS before dispatch", () => {
    expect(() => buildFocusNfcePayload(venda, [{ ...item, pis_situacao_tributaria: null }], new Map([[product.id, product]])))
      .toThrow("ausentes no item da venda");
  });

  it("does not replace a sale snapshot with current product taxes", () => {
    const result = buildFocusNfcePayload(venda, [item], new Map([[product.id, { ...product, pis_situacao_tributaria: "99" }]]));
    expect(result.items[0].pis_situacao_tributaria).toBe("49");
  });

  it("blocks taxable federal CSTs until tax bases and values are implemented", () => {
    expect(() => buildFocusNfcePayload(venda, [{ ...item, pis_situacao_tributaria: "01" }], new Map([[product.id, product]])))
      .toThrow("exige cálculo fiscal");
  });

  it("maps a reviewed item into the Focus payload", () => {
    const result = buildFocusNfcePayload(venda, [item], new Map([[product.id, product]]));
    expect(result.cnpj_emitente).toBe("65132087000104");
    expect(result.valor_total).toBe("100.00");
    expect(result.items[0]).toMatchObject({
      icms_situacao_tributaria: "102", pis_situacao_tributaria: "49",
      cofins_situacao_tributaria: "49"
    });
  });

  it("preserves authorization protocol separately from cancellation protocol", () => {
    const result = normalizeFocusResult({ status: "cancelado", numero_protocolo: "cancel-123" });
    expect(result.status).toBe("CANCELADA");
    expect(result.protocolo).toBeUndefined();
    expect(result.protocolo_cancelamento).toBe("cancel-123");
  });

  it("uses stable references and rejects malformed IDs", () => {
    expect(focusReference("aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee")).toBe("coreflowaaaaaaaabbbb4ccc8dddeeeeeeeeeeee");
    expect(() => focusReference("bad-id")).toThrow("inválido");
  });
});
