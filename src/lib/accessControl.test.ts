import { describe, expect, it } from "vitest";
import { canAccessModule, canEdit, editBlockReason } from "./accessControl";

describe("controle de acesso por cargo", () => {
  it("libera todos os módulos empresariais para admin", () => {
    expect(canAccessModule("admin", "pdv", false)).toBe(true);
    expect(canAccessModule("admin", "usuarios", false)).toBe(true);
    expect(canAccessModule("admin", "fiscal", false)).toBe(true);
  });

  it("limita operador ao fluxo de venda", () => {
    expect(canAccessModule("operador", "pdv", false)).toBe(true);
    expect(canAccessModule("operador", "vendas", false)).toBe(true);
    expect(canAccessModule("operador", "produtos", false)).toBe(false);
    expect(canEdit("operador", "sales")).toBe(true);
    expect(canEdit("operador", "stock")).toBe(false);
  });

  it("mantém visualizador somente leitura", () => {
    expect(canAccessModule("visualizador", "relatorios", false)).toBe(true);
    expect(canEdit("visualizador", "sales")).toBe(false);
    expect(canEdit("visualizador", "customers")).toBe(false);
  });

  it("isola o Core Admin dos cargos empresariais", () => {
    expect(canAccessModule(undefined, "superadmin", true)).toBe(true);
    expect(canAccessModule(undefined, "dashboard", true)).toBe(false);
    expect(canAccessModule("admin", "superadmin", false)).toBe(false);
  });

  it("permite restringir ações individuais sem conceder além do cargo", () => {
    expect(canEdit("admin", "sales", ["sales"])).toBe(false);
    expect(canEdit("admin", "products", ["sales"])).toBe(true);
    expect(canEdit("operador", "users", [])).toBe(false);
    expect(canEdit("operador", "nfce", ["nfce"])).toBe(false);
    expect(canEdit("operador", "nfce", [])).toBe(true);
  });

  it("identifica o motivo real de bloqueio da entrada de notas", () => {
    expect(editBlockReason("admin", "products", [], false)).toBe("license");
    expect(editBlockReason("admin", "products", ["products"], true)).toBe("individual");
    expect(editBlockReason("operador", "products", [], true)).toBe("role");
    expect(editBlockReason("admin", "products", [], true)).toBeNull();
  });
});
