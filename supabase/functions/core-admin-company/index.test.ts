import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../_shared/admin.ts", () => ({ requireSuperAdmin: vi.fn() }));
import { requireSuperAdmin } from "../_shared/admin.ts";

let handler: (request: Request) => Promise<Response>;
const update = vi.fn();
const select = vi.fn();
const id = "12345678-1234-1234-1234-123456789abc";

beforeAll(async () => {
  vi.stubGlobal("Deno", { serve: (callback: typeof handler) => { handler = callback; } });
  await import("./index.ts");
});

beforeEach(() => {
  vi.clearAllMocks();
  update.mockImplementation((patch) => ({ eq: () => ({ select: () => ({ maybeSingle: async () => ({ data: { id, cnpj: "36034870000129", ...patch }, error: null }) }) }) }));
  select.mockImplementation(() => ({ eq: () => ({ maybeSingle: async () => ({ data: { id, cnpj: "36034870000129" }, error: null }) }) }));
  vi.mocked(requireSuperAdmin).mockResolvedValue({ service: { from: () => ({ select, update }) } } as any);
});

function request(body: Record<string, unknown>) {
  return new Request("https://test.local/core-admin-company", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body)
  });
}

const valid = {
  action: "update", empresa_id: id, razao_social: "Empresa Teste Ltda", nome_fantasia: "Empresa Teste",
  cnpj: "00000000000000", inscricao_estadual: "126322759", regime_tributario: "simples_nacional",
  uf: "MA", municipio: "Pedreiras"
};

describe("core admin company editing", () => {
  it("loads a company after Core Admin authorization", async () => {
    expect((await handler(request({ action: "get", empresa_id: id }))).status).toBe(200);
    expect(select).toHaveBeenCalled();
  });

  it("updates only allowed company fields and never changes CNPJ", async () => {
    expect((await handler(request(valid))).status).toBe(200);
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ inscricao_estadual: "126322759", regime_tributario: "simples_nacional" }));
    expect(update.mock.calls[0][0]).not.toHaveProperty("cnpj");
  });

  it.each([{ inscricao_estadual: "" }, { regime_tributario: "invalid" }, { uf: "" }])("rejects invalid changes: %j", async (change) => {
    expect((await handler(request({ ...valid, ...change }))).status).toBe(400);
    expect(update).not.toHaveBeenCalled();
  });

  it("requires a Core Admin session", async () => {
    vi.mocked(requireSuperAdmin).mockRejectedValue(new Error("Acesso restrito ao Core Admin."));
    expect((await handler(request(valid))).status).toBe(500);
    expect(update).not.toHaveBeenCalled();
  });
});
