import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./supabase.ts", () => ({ assertSaleAccess: vi.fn(), createServiceClient: vi.fn() }));
vi.mock("./fiscal.ts", () => ({ validateFiscalItems: vi.fn(), makeFiscalStoragePath: vi.fn() }));
vi.mock("./focus.ts", async (importOriginal) => ({
  ...await importOriginal<typeof import("./focus.ts")>(),
  getFocusClient: vi.fn(),
  buildFocusNfcePayload: vi.fn(() => ({ cnpj_emitente: "65132087000104" }))
}));

import { emitNfceForSale } from "./emit-nfce.ts";
import { getFocusClient } from "./focus.ts";
import { assertSaleAccess } from "./supabase.ts";

const sale = { id: "sale-a", empresa_id: "company-a", status_venda: "FINALIZADA", status_fiscal: "NAO_EMITIDA" };
const doc = { id: "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee", empresa_id: "company-a", venda_id: "sale-a", status: "ENVIANDO" };
const client = { request: vi.fn(), download: vi.fn() };

function serviceWith(results: Array<{ data?: unknown; error?: unknown }>) {
  const writes: Array<{ table: string; values: any }> = [];
  const from = vi.fn((table: string) => {
    const result = results.shift();
    if (!result) throw new Error(`Unexpected query: ${table}`);
    const builder: any = {
      select: () => builder, eq: () => builder, in: () => builder,
      update: (values: unknown) => { writes.push({ table, values }); return builder; },
      upsert: (values: unknown) => { writes.push({ table, values }); return builder; },
      maybeSingle: async () => result, single: async () => result,
      then: (resolve: (value: unknown) => unknown) => Promise.resolve(result).then(resolve)
    };
    return builder;
  });
  return { service: { from } as any, writes, from };
}

function pendingResults() {
  return [
    { data: sale }, { data: null }, { data: { ambiente: "homologacao", ativo: true } },
    {}, { data: doc }, { data: { id: sale.id } },
    { data: [{ id: "item-a", produto_id: "product-a", ncm: "61091000", cfop: "5102", csosn: "102" }] },
    { data: [{ id: "product-a", empresa_id: "company-a" }] }
  ];
}

describe("NFC-e Focus dispatch", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getFocusClient).mockResolvedValue(client as any);
  });

  it("checks company permission before dispatch", async () => {
    vi.mocked(assertSaleAccess).mockRejectedValueOnce(new Error("Forbidden"));
    const { service, writes } = serviceWith([{ data: sale }]);
    await expect(emitNfceForSale(service, { id: "user-a" } as any, sale.id)).rejects.toThrow("Forbidden");
    expect(writes).toEqual([]);
    expect(client.request).not.toHaveBeenCalled();
  });

  it("does not issue cancelled sales", async () => {
    const { service, writes } = serviceWith([{ data: { ...sale, status_venda: "CANCELADA" } }]);
    await expect(emitNfceForSale(service, { id: "user-a" } as any, sale.id)).rejects.toThrow("finalizadas");
    expect(writes).toEqual([]);
  });

  it("returns existing authorization without dispatching again", async () => {
    const { service } = serviceWith([{ data: sale }, { data: { ...doc, status: "AUTORIZADA" } }]);
    expect((await emitNfceForSale(service, { id: "user-a" } as any, sale.id)).idempotent).toBe(true);
    expect(client.request).not.toHaveBeenCalled();
  });

  it("does not resend a rejected document that already carries a fiscal key", async () => {
    const { service, writes } = serviceWith([{ data: sale }, { data: { ...doc, status: "REJEITADA", chave_acesso: "1".repeat(44) } }]);
    await expect(emitNfceForSale(service, { id: "user-a" } as any, sale.id)).rejects.toThrow("reconcilie");
    expect(writes).toEqual([]);
    expect(client.request).not.toHaveBeenCalled();
  });

  it("blocks production before creating a document", async () => {
    const { service, writes } = serviceWith([{ data: sale }, { data: null }, { data: { ambiente: "producao" } }]);
    await expect(emitNfceForSale(service, { id: "user-a" } as any, sale.id)).rejects.toThrow("Produção permanece bloqueada");
    expect(writes).toEqual([]);
  });

  it("does not create a document without a company token", async () => {
    vi.mocked(getFocusClient).mockRejectedValueOnce(new Error("Token da API Focus não configurado"));
    const { service, writes } = serviceWith(pendingResults().slice(0, 3));
    await expect(emitNfceForSale(service, { id: "user-a" } as any, sale.id)).rejects.toThrow("não configurado");
    expect(writes).toEqual([]);
  });

  it("does not dispatch if another request already claimed the document", async () => {
    const results = pendingResults();
    results[4] = { data: null };
    const { service } = serviceWith(results);
    await expect(emitNfceForSale(service, { id: "user-a" } as any, sale.id)).rejects.toThrow("outra solicitação");
    expect(client.request).not.toHaveBeenCalled();
  });

  it("releases the document when the sale changes before the claim", async () => {
    const results = pendingResults();
    results[5] = { data: null };
    const { service, writes } = serviceWith([...results.slice(0, 6), {}]);
    await expect(emitNfceForSale(service, { id: "user-a" } as any, sale.id)).rejects.toThrow("Venda mudou");
    expect(writes.at(-1)).toEqual({ table: "documentos_fiscais", values: { status: "NAO_EMITIDA" } });
    expect(client.request).not.toHaveBeenCalled();
  });

  it("keeps ENVIANDO on an uncertain API failure without touching stock", async () => {
    client.request.mockRejectedValueOnce(new Error("Timeout"));
    const { service, writes, from } = serviceWith(pendingResults());
    await expect(emitNfceForSale(service, { id: "user-a" } as any, sale.id)).rejects.toThrow("Timeout");
    expect(writes.at(-1)).toEqual({ table: "vendas", values: { status_fiscal: "ENVIANDO" } });
    expect(from.mock.calls.some(([table]) => table === "movimentacoes_estoque")).toBe(false);
  });

  it("claims the document before reading items and releases it on preflight failure", async () => {
    const results = pendingResults();
    results[6] = { data: null, error: new Error("Items unavailable") };
    const { service, writes, from } = serviceWith([...results.slice(0, 7), {}, {}]);
    await expect(emitNfceForSale(service, { id: "user-a" } as any, sale.id)).rejects.toThrow("Items unavailable");
    expect(from.mock.calls.map(([table]) => table)).toEqual([
      "vendas", "documentos_fiscais", "configuracoes_fiscais", "documentos_fiscais", "documentos_fiscais",
      "vendas", "venda_itens", "documentos_fiscais", "vendas"
    ]);
    expect(writes.slice(-2)).toEqual([
      { table: "documentos_fiscais", values: { status: "NAO_EMITIDA" } },
      { table: "vendas", values: { status_fiscal: "NAO_EMITIDA" } }
    ]);
    expect(client.request).not.toHaveBeenCalled();
  });

  it("does not accept authorization without key and protocol", async () => {
    client.request.mockResolvedValue({ status: "autorizado" });
    const { service, writes } = serviceWith(pendingResults());
    await expect(emitNfceForSale(service, { id: "user-a" } as any, sale.id)).rejects.toThrow("chave ou protocolo");
    expect(writes.some(({ values }) => values.status === "AUTORIZADA")).toBe(false);
  });

  it.each(["autorizado", "erro_autorizacao"] as const)("persists the Focus %s status without another sale or stock write", async (status) => {
    client.request.mockResolvedValueOnce({
      status, chave_nfe: `NFe${"1".repeat(44)}`, numero_protocolo: "test-protocol", mensagem_sefaz: "Rejeitada em teste"
    });
    const mapped = status === "autorizado" ? "AUTORIZADA" : "REJEITADA";
    const { service, writes, from } = serviceWith([...pendingResults(), { data: { ...doc, status: mapped } }, {}]);
    const result = await emitNfceForSale(service, { id: "user-a" } as any, sale.id);
    expect(result.document.status).toBe(mapped);
    expect(writes.at(-1)).toEqual({ table: "vendas", values: { status_fiscal: mapped } });
    expect(from.mock.calls.some(([table]) => table === "movimentacoes_estoque")).toBe(false);
    expect(client.request).toHaveBeenCalledWith("POST", expect.stringMatching(/^\/v2\/nfce\?ref=coreflow/), expect.objectContaining({ cnpj_emitente: "65132087000104" }));
  });
});
