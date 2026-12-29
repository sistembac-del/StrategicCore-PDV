import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../_shared/supabase.ts", () => ({
  assertCompanyRole: vi.fn(), getCompanyDeniedActions: vi.fn(),
  createServiceClient: vi.fn(), getAuthenticatedUser: vi.fn()
}));
import { assertCompanyRole, createServiceClient, getAuthenticatedUser, getCompanyDeniedActions } from "../_shared/supabase.ts";

let handler: (request: Request) => Promise<Response>;
const update = vi.fn();

beforeAll(async () => {
  vi.stubGlobal("Deno", { serve: (callback: typeof handler) => { handler = callback; } });
  await import("./index.ts");
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getAuthenticatedUser).mockResolvedValue({ id: "admin" } as any);
  vi.mocked(getCompanyDeniedActions).mockResolvedValue(["sales"]);
  const service = { from: (table: string) => {
    expect(table).toBe("usuarios_empresas");
    return {
      select: () => ({ eq: () => ({ eq: () => ({ single: async () => ({
        data: { permissoes_negadas: ["nfce"] }, error: null
      }) }) }) }),
      update: update.mockImplementation((patch) => ({
        eq: () => ({ eq: () => ({ select: () => ({ single: async () => ({ data: patch, error: null }) }) }) })
      }))
    };
  } };
  vi.mocked(createServiceClient).mockReturnValue(service as any);
});

function request(body: unknown) {
  return new Request("https://test.local/company-update-user", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body)
  });
}

describe("company admin cannot bypass individual restrictions", () => {
  it("preserves target restrictions and inherits the admin's restrictions", async () => {
    const response = await handler(request({ empresa_id: "company", usuarios_empresas_id: "link", perfil: "admin" }));
    expect(response.status).toBe(200);
    expect(assertCompanyRole).toHaveBeenCalledWith(expect.anything(), "admin", "company", ["admin"], "users");
    expect(update).toHaveBeenCalledWith({ perfil: "admin", permissoes_negadas: ["nfce", "sales"] });
  });

  it("blocks updates when the admin's user-management action is revoked", async () => {
    vi.mocked(assertCompanyRole).mockRejectedValue(new Error("Permissão individual bloqueada."));
    const response = await handler(request({ empresa_id: "company", usuarios_empresas_id: "link", ativo: true }));
    expect(response.status).toBe(500);
    expect(update).not.toHaveBeenCalled();
  });
});
