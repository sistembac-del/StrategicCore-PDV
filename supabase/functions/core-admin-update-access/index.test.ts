import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../_shared/admin.ts", () => ({ requireSuperAdmin: vi.fn() }));
import { requireSuperAdmin } from "../_shared/admin.ts";

let handler: (request: Request) => Promise<Response>;
const update = vi.fn();

beforeAll(async () => {
  vi.stubGlobal("Deno", { serve: (callback: typeof handler) => { handler = callback; } });
  await import("./index.ts");
});

beforeEach(() => {
  vi.clearAllMocks();
  update.mockImplementation((patch) => ({ eq: () => ({ select: () => ({
    single: async () => ({ data: { id: "link-1", ...patch }, error: null })
  }) }) }));
  vi.mocked(requireSuperAdmin).mockResolvedValue({ service: {
    from: () => ({ update })
  } } as any);
});

function request(body: unknown) {
  return new Request("https://test.local/core-admin-update-access", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body)
  });
}

describe("individual company permissions", () => {
  it("saves validated restrictions for one membership", async () => {
    const response = await handler(request({ usuarios_empresas_id: "link-1", permissoes_negadas: ["sales", "nfce"] }));
    expect(response.status).toBe(200);
    expect(update).toHaveBeenCalledWith({ permissoes_negadas: ["sales", "nfce"] });
  });

  it.each([["unknown"], ["sales", "sales"]])("rejects invalid or duplicate restrictions: %j", async (denied) => {
    const response = await handler(request({ usuarios_empresas_id: "link-1", permissoes_negadas: denied }));
    expect(response.status).toBe(400);
    expect(update).not.toHaveBeenCalled();
  });

  it("resets individual restrictions when the role changes", async () => {
    const response = await handler(request({ usuarios_empresas_id: "link-1", perfil: "gerente" }));
    expect(response.status).toBe(200);
    expect(update).toHaveBeenCalledWith({ perfil: "gerente", permissoes_negadas: [] });
  });

  it("does not update without a Core Admin session", async () => {
    vi.mocked(requireSuperAdmin).mockRejectedValue(new Error("Acesso restrito ao Core Admin."));
    expect((await handler(request({ usuarios_empresas_id: "link-1", permissoes_negadas: ["sales"] }))).status).toBe(500);
    expect(update).not.toHaveBeenCalled();
  });
});
