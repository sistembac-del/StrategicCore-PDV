import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../_shared/admin.ts", () => ({ requireSuperAdmin: vi.fn(), normalizeEmail: (value: string) => value.trim().toLowerCase() }));
import { requireSuperAdmin } from "../_shared/admin.ts";

let handler: (request: Request) => Promise<Response>;
const createUser = vi.fn();
const insertCompany = vi.fn();

beforeAll(async () => {
  vi.stubGlobal("Deno", { serve: (callback: typeof handler) => { handler = callback; } });
  await import("./index.ts");
});

beforeEach(() => {
  vi.clearAllMocks();
  createUser.mockResolvedValue({ data: { user: { id: "user-1" } }, error: null });
  insertCompany.mockImplementation((record) => ({ select: () => ({ single: async () => ({ data: { id: "company-1", nome_fantasia: record.nome_fantasia }, error: null }) }) }));
  vi.mocked(requireSuperAdmin).mockResolvedValue({ service: {
    auth: { admin: { createUser } },
    from: (table: string) => table === "empresas"
      ? { insert: insertCompany }
      : table === "usuarios_empresas"
        ? { insert: async () => ({ error: null }) }
        : { upsert: async () => ({ error: null }) }
  } } as any);
});

function request(body: Record<string, unknown>) {
  return new Request("https://test.local/core-admin-create-retailer", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body)
  });
}

const valid = {
  email: "owner@example.com", razao_social: "Empresa Teste Ltda", nome_fantasia: "Empresa Teste",
  cnpj: "36.034.870/0001-29", inscricao_estadual: "126322759", regime_tributario: "simples_nacional",
  uf: "MA", municipio: "Pedreiras", dominio: "example.com", dominio_status: "pendente"
};

describe("core admin company creation", () => {
  it("stores the explicitly informed fiscal registration", async () => {
    const response = await handler(request(valid));
    expect(response.status).toBe(200);
    expect(insertCompany).toHaveBeenCalledWith(expect.objectContaining({
      cnpj: "36034870000129", inscricao_estadual: "126322759", regime_tributario: "simples_nacional", uf: "MA"
    }));
  });

  it.each([
    { inscricao_estadual: "" }, { regime_tributario: "" }, { inscricao_estadual: "123-abc" },
    { regime_tributario: "unknown" }
  ])("does not create a user with incomplete fiscal data: %j", async (change) => {
    const response = await handler(request({ ...valid, ...change }));
    expect(response.status).toBe(400);
    expect(createUser).not.toHaveBeenCalled();
    expect(insertCompany).not.toHaveBeenCalled();
  });

  it("requires a Core Admin session", async () => {
    vi.mocked(requireSuperAdmin).mockRejectedValue(new Error("Acesso restrito ao Core Admin."));
    expect((await handler(request(valid))).status).toBe(500);
    expect(createUser).not.toHaveBeenCalled();
  });
});
