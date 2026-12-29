import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../_shared/admin.ts", () => ({
  requireSuperAdmin: vi.fn(), normalizeEmail: (email: string) => email.trim().toLowerCase()
}));
import { requireSuperAdmin } from "../_shared/admin.ts";

let handler: (request: Request) => Promise<Response>;
const listUsers = vi.fn();
const inviteUserByEmail = vi.fn();
const rpc = vi.fn();
const companyIds = ["f2000000-0000-0000-0000-000000000001", "f2000000-0000-0000-0000-000000000002"];
let memberRows: unknown[] = [];

beforeAll(async () => {
  vi.stubGlobal("Deno", { serve: (callback: typeof handler) => { handler = callback; }, env: { get: () => undefined } });
  await import("./index.ts");
});

beforeEach(() => {
  vi.clearAllMocks();
  memberRows = [];
  listUsers.mockResolvedValue({ data: { users: [] }, error: null });
  inviteUserByEmail.mockResolvedValue({ data: { user: { id: "accountant-1" } }, error: null });
  rpc.mockResolvedValue({ data: null, error: null });
  vi.mocked(requireSuperAdmin).mockResolvedValue({
    user: { id: "core-admin-1" },
    service: {
      auth: { admin: { listUsers, inviteUserByEmail } }, rpc,
      from: (table: string) => ({
        select: () => ({
          in: (_field: string, ids: string[]) => ({ eq: async () => ({ data: ids.map((id) => ({ id })), error: null }) }),
          eq: () => ({ limit: async () => ({ data: table === "usuarios_empresas" ? memberRows : [], error: null }) })
        })
      })
    }
  } as any);
});

function request(body: unknown) {
  return new Request("https://test.local/core-admin-accountants", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body)
  });
}

describe("Core Admin accountant assignments", () => {
  it("invites a separate account and assigns only selected companies", async () => {
    const response = await handler(request({ action: "save", email: " Contador@Escritorio.test ", company_ids: companyIds }));
    expect(response.status).toBe(200);
    expect(inviteUserByEmail).toHaveBeenCalledWith("contador@escritorio.test", { redirectTo: "https://coreflow-pdv.pages.dev" });
    expect(rpc).toHaveBeenCalledWith("core_admin_definir_empresas_contador", {
      p_contador_id: "accountant-1", p_empresas: companyIds, p_operador_id: "core-admin-1"
    });
  });

  it("rejects duplicate company IDs before invitation", async () => {
    const response = await handler(request({ action: "save", email: "contador@test.com", company_ids: [companyIds[0], companyIds[0]] }));
    expect(response.status).toBe(400);
    expect(inviteUserByEmail).not.toHaveBeenCalled();
  });

  it("does not reuse an employee account", async () => {
    listUsers.mockResolvedValue({ data: { users: [{ id: "employee-1", email: "contador@test.com" }] }, error: null });
    memberRows = [{ id: "link-1" }];
    const response = await handler(request({ action: "save", email: "contador@test.com", company_ids: companyIds }));
    expect(response.status).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("does not assign companies without Core Admin authentication", async () => {
    vi.mocked(requireSuperAdmin).mockRejectedValue(new Error("Acesso restrito ao Core Admin."));
    expect((await handler(request({ action: "save", email: "contador@test.com", company_ids: companyIds }))).status).toBe(500);
    expect(inviteUserByEmail).not.toHaveBeenCalled();
  });
});
