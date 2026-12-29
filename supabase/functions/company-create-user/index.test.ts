import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../_shared/supabase.ts", () => ({
  assertCompanyCanCreateUser: vi.fn(), assertCompanyRole: vi.fn(),
  getCompanyDeniedActions: vi.fn(), createServiceClient: vi.fn(), getAuthenticatedUser: vi.fn()
}));
import { assertCompanyRole, createServiceClient, getAuthenticatedUser, getCompanyDeniedActions } from "../_shared/supabase.ts";

let handler: (request: Request) => Promise<Response>;
const insert = vi.fn();

beforeAll(async () => {
  vi.stubGlobal("Deno", { serve: (callback: typeof handler) => { handler = callback; } });
  await import("./index.ts");
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getAuthenticatedUser).mockResolvedValue({ id: "admin" } as any);
  vi.mocked(getCompanyDeniedActions).mockResolvedValue(["sales", "nfce"]);
  const service = {
    auth: { admin: { createUser: async () => ({ data: { user: { id: "new-user" } }, error: null }) } },
    from: () => ({ insert: insert.mockImplementation((payload) => ({
      select: () => ({ single: async () => ({ data: payload, error: null }) })
    })) })
  };
  vi.mocked(createServiceClient).mockReturnValue(service as any);
});

describe("company-created user restrictions", () => {
  it("inherits restrictions from the creating admin", async () => {
    const response = await handler(new Request("https://test.local/company-create-user", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ empresa_id: "company", email: "new@example.test", perfil: "admin", password: "temporary-pass" })
    }));
    expect(response.status).toBe(200);
    expect(assertCompanyRole).toHaveBeenCalledWith(expect.anything(), "admin", "company", ["admin"], "users");
    expect(insert).toHaveBeenCalledWith(expect.objectContaining({
      user_id: "new-user", empresa_id: "company", perfil: "admin", permissoes_negadas: ["sales", "nfce"]
    }));
  });
});
