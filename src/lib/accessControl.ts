import type { ModuleId } from "../types";

export type EditableArea = "sales" | "products" | "stock" | "customers" | "nfce" | "fiscal" | "users";

export const editableAreas: { id: EditableArea; label: string }[] = [
  { id: "sales", label: "Finalizar vendas" },
  { id: "products", label: "Cadastrar produtos" },
  { id: "stock", label: "Movimentar estoque" },
  { id: "customers", label: "Cadastrar clientes" },
  { id: "nfce", label: "Emitir e cancelar NFC-e" },
  { id: "fiscal", label: "Configurar emissão fiscal" },
  { id: "users", label: "Gerenciar usuários" }
];

export function roleCanEdit(profile: string | undefined, area: EditableArea) {
  if (profile === "admin") return true;
  if (profile === "gerente") return ["sales", "products", "stock", "customers", "nfce"].includes(area);
  if (profile === "operador") return area === "sales" || area === "nfce";
  if (profile === "estoquista") return ["products", "stock"].includes(area);
  return false;
}

export const rolePermissions: Record<string, ModuleId[]> = {
  admin: ["dashboard", "pdv", "vendas", "produtos", "estoque", "clientes", "nfce", "relatorios", "fiscal", "empresa", "usuarios", "gerais"],
  gerente: ["dashboard", "pdv", "vendas", "produtos", "estoque", "clientes", "nfce", "relatorios"],
  operador: ["pdv", "vendas", "nfce"],
  estoquista: ["dashboard", "produtos", "estoque"],
  visualizador: ["dashboard", "vendas", "produtos", "estoque", "clientes", "nfce", "relatorios"]
};

export function canAccessModule(profile: string | undefined, moduleId: ModuleId, isSuperAdmin: boolean) {
  if (isSuperAdmin && moduleId === "superadmin") return true;
  if (isSuperAdmin && !profile) return moduleId === "superadmin";
  return rolePermissions[profile ?? "visualizador"]?.includes(moduleId) ?? false;
}

export function canEdit(profile: string | undefined, area: EditableArea, denied: readonly string[] = []) {
  return roleCanEdit(profile, area) && !denied.includes(area);
}

export function editBlockReason(
  profile: string | undefined,
  area: EditableArea,
  denied: readonly string[],
  licenseOperational: boolean
): "role" | "individual" | "license" | null {
  if (!roleCanEdit(profile, area)) return "role";
  if (denied.includes(area)) return "individual";
  if (!licenseOperational) return "license";
  return null;
}
