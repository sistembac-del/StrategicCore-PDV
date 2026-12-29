import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../_shared/admin.ts", () => ({ requireSuperAdmin: vi.fn() }));

import { requireSuperAdmin } from "../_shared/admin.ts";

let handler: (request: Request) => Promise<Response>;

beforeAll(async () => {
  vi.stubGlobal("Deno", { serve: (callback: typeof handler) => { handler = callback; } });
  await import("./index.ts");
});

beforeEach(() => vi.clearAllMocks());

function request(page = 1, empresaId?: string) {
  return new Request("https://test.local/core-admin-list-users", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ page, ...(empresaId ? { empresa_id: empresaId } : {}) })
  });
}

describe("Core Admin account list", () => {
  it("includes super admins and company users as distinct Auth accounts", async () => {
    const users = [
      { id: "owner", email: "owner@example.test", user_metadata: { name: "Owner" }, created_at: "2026-09-29" },
      { id: "worker", email: "worker@example.test", user_metadata: { name: "Worker" }, created_at: "2026-09-29" }
    ];
    const from = vi.fn((table: string) => ({
      select: () => ({
        in: async () => table === "super_admins"
          ? { data: [{ user_id: "owner", role: "owner", cargo: "Diretor", ativo: true }], error: null }
          : { data: [{ id: "link", user_id: "worker", empresa_id: "company", perfil: "operador", ativo: true, empresas: { nome_fantasia: "Loja" } }], error: null }
      })
    }));
    vi.mocked(requireSuperAdmin).mockResolvedValue({ service: {
      auth: { admin: { listUsers: vi.fn().mockResolvedValue({ data: { users, total: 2 }, error: null }) } },
      from
    } } as any);

    const response = await handler(request());
    expect(response.status).toBe(200);
    const { data } = await response.json();
    expect(data.total).toBe(2);
    expect(data.accounts[0]).toMatchObject({ email: "owner@example.test", superAdminRole: "owner", companies: [] });
    expect(data.accounts[1]).toMatchObject({ email: "worker@example.test", superAdminRole: null,
      companies: [{ empresaNome: "Loja", perfil: "operador" }] });
  });

  it("returns no account data without Core Admin authorization", async () => {
    vi.mocked(requireSuperAdmin).mockRejectedValue(new Error("Acesso restrito ao Core Admin."));
    const response = await handler(request());
    expect(response.status).toBe(500);
    expect(await response.text()).not.toContain("example.test");
  });

  it("lists only the selected company's links with account diagnostics", async () => {
    const empresaId = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
    const link = { id: "link-a", user_id: "worker-a", empresa_id: empresaId, perfil: "operador", ativo: true,
      permissoes_negadas: ["nfce"],
      empresas: { nome_fantasia: "Loja A" } };
    const builder: any = {
      eq: () => builder, order: () => builder,
      range: async () => ({ data: [link], count: 1, error: null })
    };
    vi.mocked(requireSuperAdmin).mockResolvedValue({ service: {
      from: () => ({ select: () => builder }),
      auth: { admin: { getUserById: vi.fn().mockResolvedValue({ data: { user: {
        id: "worker-a", email: "worker-a@example.test", user_metadata: { name: "Operador A" },
        created_at: "2026-09-29", email_confirmed_at: "2026-09-29", last_sign_in_at: null
      } }, error: null }) } }
    } } as any);

    const response = await handler(request(1, empresaId));
    expect(response.status).toBe(200);
    const { data } = await response.json();
    expect(data.total).toBe(1);
    expect(data.accounts[0]).toMatchObject({ email: "worker-a@example.test", emailConfirmed: true,
      companies: [{ empresaId, perfil: "operador", permissoesNegadas: ["nfce"] }] });
  });
});
