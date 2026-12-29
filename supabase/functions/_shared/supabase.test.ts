import { beforeAll, describe, expect, it, vi } from "vitest";
vi.mock("https://esm.sh/@supabase/supabase-js@2.102.0", () => ({ createClient: vi.fn() }));
let assertSaleAccess: typeof import("./supabase.ts").assertSaleAccess;
beforeAll(async () => {
  vi.stubGlobal("Deno", { env: { get: () => undefined } });
  ({ assertSaleAccess } = await import("./supabase.ts"));
});

function serviceFor(role: string | null, owner = "operator-a", denied: string[] = []) {
  const filters: unknown[] = [];
  const service = { from: vi.fn((table: string) => {
    const query: any = {
      select: () => query,
      eq: (key: string, value: unknown) => { filters.push([table, key, value]); return query; },
      maybeSingle: async () => ({ data: table === "usuarios_empresas" ? (role ? { perfil: role, permissoes_negadas: denied } : null) : { usuario_id: owner }, error: null })
    };
    return query;
  }) };
  return { service: service as any, filters };
}

describe("backend sale permissions", () => {
  it("allows an operator's own sale", async () => {
    const { service, filters } = serviceFor("operador");
    await expect(assertSaleAccess(service, "operator-a", "company-a", "sale-a", ["operador"])).resolves.toBeUndefined();
    expect(filters).toContainEqual(["vendas", "empresa_id", "company-a"]);
    expect(filters).toContainEqual(["usuarios_empresas", "empresas.ativo", true]);
  });
  it("rejects another operator's sale", async () => {
    const { service } = serviceFor("operador", "operator-b");
    await expect(assertSaleAccess(service, "operator-a", "company-a", "sale-b", ["operador"])).rejects.toThrow("esta venda");
  });
  it.each([null, "estoquista", "visualizador"])("rejects a missing or unauthorized membership: %s", async (role) => {
    const { service } = serviceFor(role);
    await expect(assertSaleAccess(service, "operator-a", "company-b", "sale-b", ["admin", "operador"])).rejects.toThrow("permissão");
    expect(service.from).toHaveBeenCalledTimes(1);
  });
  it("allows the manager to access a colleague's sale in the same company", async () => {
    const { service } = serviceFor("gerente", "operator-b");
    await expect(assertSaleAccess(service, "manager-a", "company-a", "sale-b", ["gerente"])).resolves.toBeUndefined();
  });
  it("blocks an individually revoked fiscal action without hiding sale history", async () => {
    const { service } = serviceFor("operador", "operator-a", ["nfce"]);
    await expect(assertSaleAccess(service, "operator-a", "company-a", "sale-a", ["operador"], "nfce"))
      .rejects.toThrow("individual");
    await expect(assertSaleAccess(service, "operator-a", "company-a", "sale-a", ["operador"]))
      .resolves.toBeUndefined();
  });
});
