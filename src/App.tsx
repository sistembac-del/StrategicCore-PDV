import {
  AlertTriangle,
  BadgeCheck,
  BarChart3,
  Bell,
  Boxes,
  Building2,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  CreditCard,
  DatabaseZap,
  FileBadge,
  FileDown,
  FileText,
  FileUp,
  Filter,
  Gauge,
  KeyRound,
  Layers3,
  LockKeyhole,
  LogOut,
  Menu,
  Package,
  Pencil,
  Printer,
  ReceiptText,
  RefreshCcw,
  Search,
  Save,
  Settings,
  ShieldCheck,
  ShoppingCart,
  SlidersHorizontal,
  Store,
  Trash2,
  type LucideIcon,
  UserCog,
  Users,
  WalletCards,
  X
} from "lucide-react";
import type { ReactNode } from "react";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { FocusReceivedNotesBrowser } from "./components/FocusReceivedNotesBrowser";
import { createSaleAttemptTracker } from "./lib/saleAttempt";
import { printReceipt, type DesktopPrinter } from "./lib/desktopPrint";
import {
  defaultReceiptPrintSettings,
  readReceiptPrintSettings,
  saveReceiptPrintSettings,
  type ReceiptPrintSettings
} from "./lib/receiptPrint";
import {
  createCompanyForCurrentUser,
  createRetailerAccount,
  createRetailerFromCoreAdmin,
  createRemoteProduct,
  createRemoteProducts,
  createRemoteCustomer,
  createRemoteStockMovement,
  correctRemoteSaleItemFiscal,
  createCompanyUser,
  cancelRemoteSale,
  finalizeRemoteSale,
  registerBillingPayment,
  loadRemoteCustomers,
  loadRemoteAppData,
  loadRemoteStockMovements,
  loadFiscalApiStatus,
  loadCompanyUsers,
  loadCoreAdminAccounts,
  loadCompanyForCoreAdmin,
  loadFiscalSettings,
  loadGeneralSettings,
  loadSuperAdminDashboard,
  resolveCompanyDomain,
  simulateFiscalOutputRule,
  saveFiscalSettings,
  saveFocusHomologationToken,
  saveFocusReceivedToken,
  uploadFiscalCertificate,
  saveGeneralSettings,
  settleRemoteSaleStock,
  updateAccessFromCoreAdmin,
  updateCompanyProfile,
  updateCompanyLicense,
  updateCompanyFromCoreAdmin,
  updateCompanyUser,
  updateRemoteProductPricing,
  updateRemoteProduct,
  updateRemoteProductFiscalOutput,
  setRemoteProductActive,
  type SuperAdminCompanySummary,
  type CoreAdminCompanyDetails,
  type SuperAdminProfile,
  type SuperAdminUserLink,
  type CoreAdminAccountsPage,
  type AccountantCompany,
  type SaaSPlan,
  type BillingInvoice,
  type CompanyContext,
  type DomainResolution,
  type CompanyLicense,
  type CompanyUserLink,
  type Customer,
  type FiscalSettings,
  type FiscalApiStatus,
  type GeneralSettings,
  type ProductInput,
  type ProductEditInput,
  type SaleRecord,
  type SaleItemRecord,
  type StockMovement
} from "./lib/coreflowRepository";
import { canAccessModule, canEdit, editBlockReason, editableAreas, roleCanEdit, rolePermissions } from "./lib/accessControl";
import { calculateSaleTotals } from "./lib/saleRules";
import { FiscalEmissionModule } from "./components/FiscalEmissionModule";
import { ProductFiscalFields } from "./components/ProductFiscalFields";
import { FiscalOutputProducts } from "./components/FiscalOutputProducts";
import { FiscalRulesWorkbench } from "./components/FiscalRulesWorkbench";
import { AccountantPortal } from "./components/AccountantPortal";
import { CoreAdminAccountants } from "./components/CoreAdminAccountants";
import { fiscalOutputIssues, type FiscalOutputForm } from "./lib/fiscalOutput";
import { emptyFiscalFields } from "./lib/fiscalCatalog";
import { fiscalSetupIssues, saleFiscalIssues, type FiscalEmissionResult } from "./lib/fiscalEmission";
import {
  invokeFiscalFunction,
  isDemoModeEnabled,
  isPublicSignupEnabled,
  isSupabaseConfigured,
  supabase
} from "./lib/supabase";
import type { CartItem, FiscalDocument, FiscalStatus, ModuleId, NavItem, PaymentMethod, Product } from "./types";

const navItems: NavItem[] = [
  { id: "dashboard", label: "Dashboard", icon: Gauge },
  { id: "pdv", label: "PDV / Vendas", icon: ShoppingCart },
  { id: "vendas", label: "Histórico de Vendas", icon: ReceiptText },
  { id: "produtos", label: "Entrada de Notas", icon: Package },
  { id: "estoque", label: "Estoque", icon: Boxes },
  { id: "clientes", label: "Clientes", icon: Users },
  { id: "nfce", label: "Emissão de Notas", icon: FileBadge },
  { id: "relatorios", label: "Relatórios", icon: BarChart3 },
  { id: "fiscal", label: "Configurações Fiscais", icon: ShieldCheck },
  { id: "empresa", label: "Empresa", icon: Building2 },
  { id: "usuarios", label: "Usuários e Acessos", icon: UserCog },
  { id: "gerais", label: "Configurações Gerais", icon: Settings }
];

const superAdminNavItem: NavItem = { id: "superadmin", label: "Core Admin", icon: ShieldCheck };

const roleLabels: Record<string, string> = {
  admin: "Admin",
  gerente: "Gerente",
  operador: "Operador",
  estoquista: "Estoquista",
  visualizador: "Visualizador"
};

const roleOrder = ["admin", "gerente", "operador", "estoquista", "visualizador"];

function licenseBlockMessage(company?: CompanyContext | null) {
  const license = company?.license;
  if (!license) return "Empresa sem licença SaaS configurada.";
  if (!license.operacional) {
    if (license.status === "bloqueado") return license.bloqueioMotivo || "Licença bloqueada pelo Core Admin.";
    if (license.status === "vencido") return "Licença vencida. Regularize o plano para liberar a operação.";
    if (license.status === "cancelado") return "Licença cancelada.";
    if (license.status === "teste" && license.fimTeste) {
      const [year, month, day] = license.fimTeste.split("-");
      return `Período de teste encerrado em ${day}/${month}/${year}. Solicite a renovação ao Core Admin.`;
    }
    return "Licença fora do período ativo.";
  }
  return "";
}

function licenseCanOperate(company?: CompanyContext | null) {
  return !licenseBlockMessage(company);
}

function licenseCanCreateProduct(company?: CompanyContext | null) {
  const license = company?.license;
  return licenseCanOperate(company) && !!license && license.produtosAtivos < license.limiteProdutos;
}

function licenseCanCreateUser(company?: CompanyContext | null) {
  const license = company?.license;
  return licenseCanOperate(company) && !!license && license.usuariosAtivos < license.limiteUsuarios;
}

const productsSeed: Product[] = [
  {
    id: "p1",
    codigo: "PRD-001",
    codigoBarras: "7891000100019",
    descricao: "Café Premium Torrado 500g",
    categoria: "Mercearia",
    marca: "CoreMarket",
    precoCusto: 16.4,
    precoVenda: 28.9,
    margem: 76.2,
    estoqueAtual: 42,
    estoqueMinimo: 12,
    unidade: "UN",
    ncm: "09012100",
    cest: "17.096.00",
    cfop: "5102",
    origem: "0",
    csosn: "102",
    aliquotaIcms: 0,
    ativo: true
  },
  {
    id: "p2",
    codigo: "PRD-002",
    codigoBarras: "7892000200022",
    descricao: "Açúcar Cristal 1kg",
    categoria: "Mercearia",
    marca: "DoceLar",
    precoCusto: 3.7,
    precoVenda: 6.49,
    margem: 75.4,
    estoqueAtual: 8,
    estoqueMinimo: 15,
    unidade: "UN",
    ncm: "17019900",
    cfop: "5102",
    origem: "0",
    csosn: "102",
    ativo: true
  },
  {
    id: "p3",
    codigo: "PRD-003",
    codigoBarras: "7893000300035",
    descricao: "Detergente Neutro 500ml",
    categoria: "Limpeza",
    marca: "LimpMax",
    precoCusto: 1.75,
    precoVenda: 3.99,
    margem: 128,
    estoqueAtual: 65,
    estoqueMinimo: 20,
    unidade: "UN",
    ncm: "",
    cfop: "5102",
    origem: "0",
    csosn: "",
    ativo: true
  },
  {
    id: "p4",
    codigo: "PRD-004",
    codigoBarras: "7894000400048",
    descricao: "Fone Bluetooth Compact",
    categoria: "Eletrônicos",
    marca: "Pulse",
    precoCusto: 48,
    precoVenda: 89.9,
    margem: 87.3,
    estoqueAtual: 14,
    estoqueMinimo: 5,
    unidade: "UN",
    ncm: "85183000",
    cfop: "5102",
    origem: "1",
    cst: "00",
    aliquotaIcms: 18,
    ativo: true
  }
];

const documentsSeed: FiscalDocument[] = [
  {
    id: "df1",
    venda: "VD-1042",
    data: "11/05/2026 10:18",
    createdAt: "2026-05-11T10:18:00-03:00",
    cliente: "Consumidor não identificado",
    total: 183.72,
    status: "AUTORIZADA",
    numero: "000012",
    serie: "1",
    chave: "23260512345678000195650010000000121000000123",
    protocolo: "323260000194530",
    formaPagamento: "Pix"
  },
  {
    id: "df2",
    venda: "VD-1043",
    data: "11/05/2026 10:42",
    createdAt: "2026-05-11T10:42:00-03:00",
    cliente: "Mariana Alves",
    cpf: "123.456.789-09",
    total: 71.88,
    status: "REJEITADA",
    formaPagamento: "Cartão de crédito",
    motivo: "Produto sem NCM ou CST/CSOSN informado."
  },
  {
    id: "df3",
    venda: "VD-1044",
    data: "11/05/2026 11:08",
    createdAt: "2026-05-11T11:08:00-03:00",
    cliente: "Consumidor não identificado",
    total: 32.89,
    status: "NAO_EMITIDA",
    formaPagamento: "Dinheiro"
  }
];

const formatMoney = (value: number) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(value);

const statusTone: Record<FiscalStatus, string> = {
  AUTORIZADA: "success",
  REJEITADA: "danger",
  ENVIANDO: "info",
  CANCELADA: "neutral-danger",
  CONTINGENCIA: "warning",
  NAO_EMITIDA: "muted"
};

const csvDateStamp = () => new Date().toISOString().slice(0, 10);

function csvCell(value: string | number | boolean | null | undefined) {
  const text = value === null || value === undefined ? "" : String(value);
  return `"${text.replace(/"/g, "\"\"")}"`;
}

function downloadCsv(filename: string, headers: string[], rows: Array<Array<string | number | boolean | null | undefined>>) {
  const csv = [headers, ...rows].map((row) => row.map(csvCell).join(";")).join("\r\n");
  const blob = new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${filename}-${csvDateStamp()}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function exportSalesCsv(sales: SaleRecord[], filename = "coreflow-vendas") {
  downloadCsv(
    filename,
    ["Venda", "Data", "Operador", "CPF", "Pagamento", "Status venda", "Status fiscal", "Subtotal", "Desconto", "Total", "Estoque baixado", "Itens", "Motivo cancelamento"],
    sales.map((sale) => [
      sale.numero,
      sale.data,
      sale.usuarioId,
      sale.clienteCpf ?? "",
      sale.formaPagamento,
      sale.statusVenda,
      sale.statusFiscal,
      sale.subtotal.toFixed(2),
      sale.descontoTotal.toFixed(2),
      sale.total.toFixed(2),
      sale.estoqueBaixado ? "Sim" : "Nao",
      sale.itens.map((item) => `${item.codigo} ${item.descricao} x${item.quantidade}`).join(" | "),
      sale.motivoCancelamento ?? ""
    ])
  );
}

function exportFiscalDocumentsCsv(documents: FiscalDocument[], filename = "coreflow-cupons-nfce") {
  downloadCsv(
    filename,
    ["Venda", "Data", "Cliente", "CPF", "Pagamento", "Status fiscal", "Numero", "Serie", "Chave", "Protocolo", "Total", "Motivo"],
    documents.map((document) => [
      document.venda,
      document.data,
      document.cliente,
      document.cpf ?? "",
      document.formaPagamento,
      document.status,
      document.numero ?? "",
      document.serie ?? "",
      document.chave ?? "",
      document.protocolo ?? "",
      document.total.toFixed(2),
      document.motivo ?? ""
    ])
  );
}

function exportLowStockCsv(products: Product[], filename = "coreflow-estoque-baixo") {
  downloadCsv(
    filename,
    ["Codigo", "Descricao", "Categoria", "Marca", "Estoque atual", "Estoque minimo", "Unidade", "Preco venda"],
    products.map((product) => [
      product.codigo,
      product.descricao,
      product.categoria,
      product.marca,
      product.estoqueAtual,
      product.estoqueMinimo,
      product.unidade,
      product.precoVenda.toFixed(2)
    ])
  );
}

type CsvProductImport = {
  valid: Omit<ProductInput, "empresaId">[];
  errors: string[];
};

type StockXmlItem = {
  codigo: string;
  codigoBarras?: string;
  descricao: string;
  quantidade: number;
  valorUnitario: number;
  valorTotal: number;
  unidade?: string;
  ncm?: string;
  cfop?: string;
};

type StockXmlImport = {
  items: StockXmlItem[];
  errors: string[];
  chaveAcesso?: string;
  destinatarioCnpj?: string;
  numero?: string;
  emitente?: string;
  total?: number;
};

type StockXmlMovementInput = StockXmlItem & {
  produtoId: string;
  produtoDescricao: string;
  documentoOrigem?: string;
};

type InvoiceProductImportInput = StockXmlItem & {
  precoVenda: number;
  produtoId?: string;
  produtoDescricao?: string;
  documentoOrigem?: string;
};

type IbgeState = {
  id: number;
  sigla: string;
  nome: string;
};

type IbgeMunicipality = {
  id: number;
  nome: string;
};

const normalizeCsvKey = (value: string) =>
  value
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "");

const csvColumnAliases: Record<string, string[]> = {
  codigo: ["codigo", "codigo_interno", "sku"],
  codigoBarras: ["codigo_barras", "cod_barras", "barras", "ean", "gtin"],
  descricao: ["descricao", "descrição", "nome", "produto"],
  categoria: ["categoria", "grupo"],
  marca: ["marca", "fabricante"],
  precoCusto: ["preco_custo", "preço_custo", "custo"],
  precoVenda: ["preco_venda", "preço_venda", "preco", "preço", "venda"],
  estoqueAtual: ["estoque_atual", "estoque", "saldo"],
  estoqueMinimo: ["estoque_minimo", "estoque_mínimo", "minimo", "mínimo"],
  unidade: ["unidade", "un"],
  ncm: ["ncm"],
  cest: ["cest"],
  cfop: ["cfop"],
  origem: ["origem"],
  csosn: ["csosn"],
  cst: ["cst"],
  aliquotaIcms: ["aliquota_icms", "alíquota_icms", "icms"],
  unidadeComercialFiscal: ["unidade_comercial_fiscal", "unidade_fiscal", "un_fiscal"]
};

function parseCsvRows(text: string, delimiter: "," | ";") {
  const rows: string[][] = [];
  let current = "";
  let row: string[] = [];
  let inQuotes = false;

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    const next = text[index + 1];

    if (char === "\"" && inQuotes && next === "\"") {
      current += "\"";
      index += 1;
      continue;
    }

    if (char === "\"") {
      inQuotes = !inQuotes;
      continue;
    }

    if (char === delimiter && !inQuotes) {
      row.push(current.trim());
      current = "";
      continue;
    }

    if ((char === "\n" || char === "\r") && !inQuotes) {
      if (char === "\r" && next === "\n") index += 1;
      row.push(current.trim());
      if (row.some(Boolean)) rows.push(row);
      row = [];
      current = "";
      continue;
    }

    current += char;
  }

  row.push(current.trim());
  if (row.some(Boolean)) rows.push(row);
  return rows;
}

function parseCsvNumber(value: string | undefined, fallback = 0) {
  if (!value) return fallback;
  const normalized = value.replace(/\./g, "").replace(",", ".").replace(/[^0-9.-]/g, "");
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function parseXmlNumber(value: string | undefined, fallback = 0) {
  if (!value) return fallback;
  const trimmed = value.trim();
  const normalized = trimmed.includes(",") ? trimmed.replace(/\./g, "").replace(",", ".") : trimmed;
  const parsed = Number(normalized.replace(/[^0-9.-]/g, ""));
  return Number.isFinite(parsed) ? parsed : fallback;
}

function getXmlText(parent: Element | Document, tagName: string) {
  const byNamespace = parent.getElementsByTagNameNS("*", tagName)[0];
  const byName = parent.getElementsByTagName(tagName)[0];
  return (byNamespace ?? byName)?.textContent?.trim() ?? "";
}

function parseStockXml(text: string): StockXmlImport {
  const parser = new DOMParser();
  const xml = parser.parseFromString(text, "application/xml");
  const parseError = xml.getElementsByTagName("parsererror")[0];
  const errors: string[] = [];
  const items: StockXmlItem[] = [];

  if (parseError) return { items, errors: ["XML inválido ou corrompido."] };

  const detNodes = Array.from(xml.getElementsByTagNameNS("*", "det"));
  const detFallback = Array.from(xml.getElementsByTagName("det"));
  const details = detNodes.length ? detNodes : detFallback;

  if (!details.length) return { items, errors: ["Nenhum item de produto encontrado no XML."] };

  details.forEach((det, index) => {
    const prod = det.getElementsByTagNameNS("*", "prod")[0] ?? det.getElementsByTagName("prod")[0];
    if (!prod) {
      errors.push(`Item ${index + 1}: grupo prod não encontrado.`);
      return;
    }

    const codigo = getXmlText(prod, "cProd");
    const descricao = getXmlText(prod, "xProd");
    const quantidade = parseXmlNumber(getXmlText(prod, "qCom"), NaN);
    const valorTotal = parseXmlNumber(getXmlText(prod, "vProd"), NaN);
    const valorUnitario = parseXmlNumber(getXmlText(prod, "vUnCom"), valorTotal / quantidade);

    if (!codigo || !descricao || !Number.isFinite(quantidade) || quantidade <= 0 || !Number.isFinite(valorTotal)) {
      errors.push(`Item ${index + 1}: código, descrição, quantidade ou valor inválido.`);
      return;
    }

    items.push({
      codigo,
      codigoBarras: getXmlText(prod, "cEAN") || getXmlText(prod, "cEANTrib") || undefined,
      descricao,
      quantidade,
      valorUnitario: Number.isFinite(valorUnitario) ? valorUnitario : valorTotal / quantidade,
      valorTotal,
      unidade: getXmlText(prod, "uCom") || undefined,
      ncm: getXmlText(prod, "NCM") || undefined,
      cfop: getXmlText(prod, "CFOP") || undefined
    });
  });

  const chaveAcesso = xml.getElementsByTagNameNS("*", "infNFe")[0]?.getAttribute("Id")?.replace(/^NFe/i, "") || undefined;
  const dest = xml.getElementsByTagNameNS("*", "dest")[0] ?? xml.getElementsByTagName("dest")[0];
  const destinatarioCnpj = dest ? getXmlText(dest, "CNPJ") : undefined;
  const totalXml = getXmlText(xml, "vNF");
  return {
    items,
    errors,
    chaveAcesso,
    destinatarioCnpj,
    numero: getXmlText(xml, "nNF") || undefined,
    emitente: getXmlText(xml, "xNome") || undefined,
    total: totalXml ? parseXmlNumber(totalXml) : undefined
  };
}

const moneyLikePattern = /^\d{1,3}(?:\.\d{3})*,\d{2}$|^\d+,\d{2}$/;

function isMoneyLike(value: string) {
  return moneyLikePattern.test(value.trim());
}

function isNcmLike(value: string) {
  return /^\d{8}$/.test(value.trim());
}

function isCfopLike(value: string) {
  return /^\d{4}$/.test(value.trim());
}

function isUnitLike(value: string) {
  return /^[A-Z]{1,6}$/.test(value.trim());
}

function parseStockPdfText(text: string): StockXmlImport {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const errors: string[] = [];
  const items: StockXmlItem[] = [];
  const start = lines.findIndex((line) => line.toUpperCase().includes("DADOS DOS PRODUTOS"));
  const endCandidates = ["RESERVADO AO FISCO", "INFORMAÇÕES COMPLEMENTARES", "INFORMACOES COMPLEMENTARES", "DADOS ADICIONAIS"];
  const end = lines.findIndex((line, index) => index > start && endCandidates.some((marker) => line.toUpperCase().includes(marker)));
  const section = lines.slice(Math.max(start, 0), end > start ? end : undefined);

  if (start < 0 || !section.length) {
    return { items, errors: ["Não encontrei a tabela de produtos no PDF."] };
  }

  let index = section.findIndex((line) => line.toUpperCase().includes("ALÍQ") || line.toUpperCase().includes("ALIQ"));
  index = index >= 0 ? index + 1 : 0;

  while (index < section.length) {
    const codigo = section[index];
    const ncmIndex = section.findIndex((line, position) => position > index && position <= index + 8 && isNcmLike(line));

    if (!codigo || codigo.includes("/") || codigo.toUpperCase().includes("CÓDIGO") || codigo.toUpperCase().includes("CODIGO")) {
      index += 1;
      continue;
    }

    if (ncmIndex < 0) {
      index += 1;
      continue;
    }

    const descricao = section.slice(index + 1, ncmIndex).join(" ").trim();
    const ncm = section[ncmIndex];
    const cfopIndex = section.findIndex((line, position) => position > ncmIndex && position <= ncmIndex + 5 && isCfopLike(line));
    const cfop = section[cfopIndex];
    const unitIndex = section.findIndex((line, position) => position > cfopIndex && position <= cfopIndex + 3 && isUnitLike(line));
    const quantidadeText = section[unitIndex + 1];
    const valorUnitarioText = section[unitIndex + 2];
    const valorTotalText = section[unitIndex + 4] && isMoneyLike(section[unitIndex + 4]) ? section[unitIndex + 4] : section[unitIndex + 3];
    const quantidade = parseXmlNumber(quantidadeText, NaN);
    const valorUnitario = parseXmlNumber(valorUnitarioText, NaN);
    const valorTotal = parseXmlNumber(valorTotalText, NaN);

    if (!descricao || cfopIndex < 0 || unitIndex < 0 || !Number.isFinite(quantidade) || !Number.isFinite(valorUnitario) || !Number.isFinite(valorTotal)) {
      errors.push(`Produto ${codigo}: não foi possível ler quantidade ou valor.`);
      index = Math.max(ncmIndex + 1, index + 1);
      continue;
    }

    items.push({
      codigo,
      descricao,
      quantidade,
      valorUnitario,
      valorTotal,
      unidade: section[unitIndex],
      ncm,
      cfop
    });
    index = unitIndex + 5;
  }

  if (!items.length && !errors.length) errors.push("Nenhum item válido encontrado no PDF.");

  const chaveLineIndex = lines.findIndex((line) => line.toUpperCase().includes("CHAVE DE ACESSO"));
  const chaveAcesso = lines
    .slice(chaveLineIndex + 1, chaveLineIndex + 5)
    .find((line) => /^\d[\d\s]{30,}$/.test(line))
    ?.replace(/\s+/g, "");
  const numero = lines.find((line) => /^N[º°]\s*\d/i.test(line))?.replace(/^N[º°]\s*/i, "");
  const emitente = lines[lines.findIndex((line) => line.toUpperCase().includes("DANFE")) + 1];
  const totalIndex = lines.findIndex((line) => line.toUpperCase().includes("VALOR TOTAL DA NOTA"));
  const totalText = totalIndex >= 0 ? lines[totalIndex + 1] : "";
  const total = totalText ? parseXmlNumber(totalText) : undefined;

  return {
    items,
    errors,
    chaveAcesso,
    numero,
    emitente: emitente && !emitente.toUpperCase().includes("DOCUMENTO") ? emitente : undefined,
    total: Number.isFinite(total) ? total : undefined
  };
}

async function parseStockPdf(file: File): Promise<StockXmlImport> {
  const [pdfjsLib, workerModule] = await Promise.all([
    import("pdfjs-dist/legacy/build/pdf.mjs"),
    import("pdfjs-dist/legacy/build/pdf.worker.mjs?url")
  ]);
  pdfjsLib.GlobalWorkerOptions.workerSrc = workerModule.default;
  const document = await pdfjsLib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const pages: string[] = [];

  for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
    const page = await document.getPage(pageNumber);
    const content = await page.getTextContent();
    pages.push(content.items.map((item) => ("str" in item ? item.str : "")).join("\n"));
  }

  return parseStockPdfText(pages.join("\n"));
}

function parseProductsCsv(text: string): CsvProductImport {
  const firstLine = text.split(/\r?\n/, 1)[0] ?? "";
  const delimiter = (firstLine.match(/;/g)?.length ?? 0) >= (firstLine.match(/,/g)?.length ?? 0) ? ";" : ",";
  const rows = parseCsvRows(text, delimiter);
  const [header, ...dataRows] = rows;
  const errors: string[] = [];
  const valid: Omit<ProductInput, "empresaId">[] = [];

  if (!header?.length) return { valid, errors: ["CSV sem cabeçalho."] };

  const normalizedHeader = header.map(normalizeCsvKey);
  const getCell = (row: string[], field: keyof typeof csvColumnAliases) => {
    const index = csvColumnAliases[field].map(normalizeCsvKey).map((alias) => normalizedHeader.indexOf(alias)).find((position) => position >= 0);
    return index === undefined ? "" : row[index]?.trim() ?? "";
  };

  dataRows.forEach((row, rowIndex) => {
    const line = rowIndex + 2;
    const codigo = getCell(row, "codigo");
    const descricao = getCell(row, "descricao");
    const precoVenda = parseCsvNumber(getCell(row, "precoVenda"), NaN);
    const ncm = getCell(row, "ncm");
    const cfop = getCell(row, "cfop");

    if (!codigo || !descricao || !Number.isFinite(precoVenda) || precoVenda <= 0 || !ncm) {
      errors.push(`Linha ${line}: código, descrição, preço de venda e NCM são obrigatórios.`);
      return;
    }

    valid.push({
      codigo,
      codigoBarras: getCell(row, "codigoBarras"),
      descricao,
      categoria: getCell(row, "categoria"),
      marca: getCell(row, "marca"),
      precoCusto: parseCsvNumber(getCell(row, "precoCusto"), 0),
      precoVenda,
      estoqueAtual: parseCsvNumber(getCell(row, "estoqueAtual"), 0),
      estoqueMinimo: parseCsvNumber(getCell(row, "estoqueMinimo"), 0),
      unidade: getCell(row, "unidade") || "UN",
      ncm,
      cest: getCell(row, "cest"),
      cfop,
      origem: getCell(row, "origem"),
      csosn: getCell(row, "csosn"),
      cst: getCell(row, "cst"),
      aliquotaIcms: getCell(row, "aliquotaIcms") ? parseCsvNumber(getCell(row, "aliquotaIcms")) : undefined,
      unidadeComercialFiscal: getCell(row, "unidadeComercialFiscal") || getCell(row, "unidade") || "UN"
    });
  });

  return { valid, errors };
}

export function App() {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [passwordRecoveryMode, setPasswordRecoveryMode] = useState(() => {
    const query = new URLSearchParams(window.location.search);
    const hash = new URLSearchParams(window.location.hash.replace(/^#/, ""));
    return query.get("type") === "recovery" || hash.get("type") === "recovery";
  });
  const [activeModule, setActiveModule] = useState<ModuleId>("dashboard");
  const [fiscalSettingsTab, setFiscalSettingsTab] = useState<"emissor" | "saida" | "regras">("emissor");
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [products, setProducts] = useState<Product[]>(isDemoModeEnabled ? productsSeed : []);
  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const [stockEntryProductId, setStockEntryProductId] = useState<string | null>(null);
  const [documents, setDocuments] = useState<FiscalDocument[]>(isDemoModeEnabled ? documentsSeed : []);
  const [sales, setSales] = useState<SaleRecord[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [stockMovements, setStockMovements] = useState<StockMovement[]>([]);
  const [fiscalSettings, setFiscalSettings] = useState<FiscalSettings | null>(null);
  const [fiscalApiStatus, setFiscalApiStatus] = useState<FiscalApiStatus | null>(null);
  const [generalSettings, setGeneralSettings] = useState<GeneralSettings | null>(null);
  const [companyUsers, setCompanyUsers] = useState<CompanyUserLink[]>([]);
  const [companyContext, setCompanyContext] = useState<CompanyContext | null>(null);
  const [domainContext, setDomainContext] = useState<DomainResolution | null>(null);
  const [domainResolved, setDomainResolved] = useState(false);
  const [superAdminProfile, setSuperAdminProfile] = useState<SuperAdminProfile | null>(null);
  const [accountantCompanies, setAccountantCompanies] = useState<AccountantCompany[]>([]);
  const [accountantAccount, setAccountantAccount] = useState(false);
  const [remoteMode, setRemoteMode] = useState(false);
  const [loadingRemote, setLoadingRemote] = useState(false);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [cartVisible, setCartVisible] = useState(false);
  const [globalDiscount, setGlobalDiscount] = useState(0);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("Pix");
  const [consumerCpf, setConsumerCpf] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [receiptSale, setReceiptSale] = useState<SaleRecord | null>(null);
  const [autoPrintReceipt, setAutoPrintReceipt] = useState(false);
  const [receiptPrintSettings, setReceiptPrintSettings] = useState<ReceiptPrintSettings>(defaultReceiptPrintSettings);
  const [toast, setToast] = useState("");
  const finalizingSale = useRef(false);
  const saleAttempts = useRef(createSaleAttemptTracker());
  const remoteLoadVersion = useRef(0);
  const sessionVersion = useRef(0);

  const { subtotal, discountTotal, total: cartTotal } = calculateSaleTotals(cart, globalDiscount);
  const allowNegativeStock = generalSettings?.permitirEstoqueNegativo ?? false;
  const decreaseStockOnSale = generalSettings?.baixaEstoqueAoFinalizar ?? true;
  const restoreStockOnCancel = generalSettings?.cancelamentoEstornaEstoque ?? true;

  useEffect(() => {
    setReceiptPrintSettings(readReceiptPrintSettings(companyContext?.empresaId ?? "demo"));
  }, [companyContext?.empresaId]);

  const filteredProducts = useMemo(() => {
    const term = searchTerm.toLowerCase().trim();
    if (!term) return [];
    return products.filter(
      (product) =>
        product.descricao.toLowerCase().includes(term) ||
        product.codigo.toLowerCase().includes(term) ||
        product.codigoBarras.includes(term) ||
        product.categoria.toLowerCase().includes(term)
    );
  }, [products, searchTerm]);

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) {
      setDomainResolved(true);
      return;
    }

    let cancelled = false;
    resolveCompanyDomain(window.location.hostname)
      .then((resolution) => {
        if (!cancelled) setDomainContext(resolution);
      })
      .catch((error) => {
        if (!cancelled) setToast(error instanceof Error ? error.message : "Falha ao resolver domínio da empresa.");
      })
      .finally(() => {
        if (!cancelled) setDomainResolved(true);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!domainResolved || !isSupabaseConfigured || !supabase) return;

    supabase.auth.getSession().then(({ data }) => {
      if (data.session && !passwordRecoveryMode) {
        setIsAuthenticated(true);
        refreshRemoteData();
      }
    });

    const { data: authListener } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") resetSessionData();
      if (event === "PASSWORD_RECOVERY") {
        resetSessionData();
        setPasswordRecoveryMode(true);
        setIsAuthenticated(false);
      }
    });

    return () => authListener.subscription.unsubscribe();
  }, [domainResolved, domainContext?.empresaId, passwordRecoveryMode]);

  useEffect(() => {
    if (!isAuthenticated) return;
    if (canAccessModule(companyContext?.perfil, activeModule, Boolean(superAdminProfile))) return;

    if (superAdminProfile) {
      setActiveModule("superadmin");
      return;
    }

    const firstAllowed = rolePermissions[companyContext?.perfil ?? "visualizador"]?.[0] ?? "dashboard";
    setActiveModule(firstAllowed);
  }, [isAuthenticated, activeModule, companyContext?.perfil, superAdminProfile]);

  async function refreshRemoteData(preferredEmpresaId = domainContext?.empresaId) {
    if (!isSupabaseConfigured) return;

    const version = ++remoteLoadVersion.current;
    setLoadingRemote(true);
    try {
      const data = await loadRemoteAppData(preferredEmpresaId);
      if (version !== remoteLoadVersion.current) return;
      setRemoteMode(Boolean(data.company));
      setCompanyContext(data.company);
      setSuperAdminProfile(data.superAdmin);
      setAccountantCompanies(data.accountantCompanies ?? []);
      setAccountantAccount(Boolean(data.accountantAccount));
      if (data.company) {
        setProducts(data.products);
        setDocuments(data.documents);
        setSales(data.sales);
        const [remoteCustomers, remoteMovements, remoteFiscalSettings, remoteGeneralSettings, remoteCompanyUsers, remoteFiscalApiStatus] = await Promise.all([
          loadRemoteCustomers(data.company.empresaId),
          loadRemoteStockMovements(data.company.empresaId),
          loadFiscalSettings(data.company.empresaId),
          loadGeneralSettings(data.company.empresaId),
          loadCompanyUsers(data.company.empresaId),
          loadFiscalApiStatus(data.company.empresaId).catch(() => null)
        ]);
        if (version !== remoteLoadVersion.current) return;
        setCustomers(remoteCustomers);
        setStockMovements(remoteMovements);
        setFiscalSettings(remoteFiscalSettings);
        setGeneralSettings(remoteGeneralSettings);
        setCompanyUsers(remoteCompanyUsers);
        setFiscalApiStatus(remoteFiscalApiStatus);
      } else {
        setProducts([]);
        setDocuments([]);
        setSales([]);
        setCustomers([]);
        setCompanyUsers([]);
      }
    } catch (error) {
      if (version !== remoteLoadVersion.current) return;
      setToast(error instanceof Error ? error.message : "Falha ao carregar dados do Supabase.");
    } finally {
      if (version === remoteLoadVersion.current) setLoadingRemote(false);
    }
  }

  async function handleLogin(email: string, password: string) {
    if (isSupabaseConfigured && supabase) {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) {
        const networkUnavailable = /failed to fetch|network|name_not_resolved/i.test(error.message);
        setToast(
          networkUnavailable
            ? "O serviço de autenticação está temporariamente indisponível. Aguarde a reativação do Supabase e tente novamente."
            : error.message
        );
        return;
      }
      await refreshRemoteData();
    } else if (!isDemoModeEnabled) {
      setToast("O CoreFlow não está configurado para autenticação. Contate o administrador do sistema.");
      return;
    }
    setIsAuthenticated(true);
  }

  async function handleRequestPasswordReset(email: string) {
    if (!supabase || !isSupabaseConfigured) {
      setToast("A recuperação de senha está indisponível porque a autenticação não foi configurada.");
      return;
    }

    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail) {
      setToast("Informe seu e-mail para recuperar a senha.");
      return;
    }

    const redirectUrl = new URL(window.location.href);
    redirectUrl.search = "?type=recovery";
    redirectUrl.hash = "";
    const { error } = await supabase.auth.resetPasswordForEmail(normalizedEmail, {
      redirectTo: redirectUrl.toString()
    });

    if (error) {
      setToast(error.message);
      return;
    }

    setToast("Se o e-mail estiver cadastrado, você receberá o link para criar uma nova senha.");
  }

  async function handleUpdatePassword(password: string) {
    if (!supabase) {
      setToast("A autenticação não está configurada.");
      return;
    }

    const { error } = await supabase.auth.updateUser({ password });
    if (error) {
      setToast(error.message);
      return;
    }

    await supabase.auth.signOut();
    window.history.replaceState({}, document.title, window.location.pathname);
    setPasswordRecoveryMode(false);
    setIsAuthenticated(false);
    setToast("Senha atualizada. Entre novamente com a nova senha.");
  }

  async function handleCancelPasswordReset() {
    if (supabase) await supabase.auth.signOut();
    window.history.replaceState({}, document.title, window.location.pathname);
    setPasswordRecoveryMode(false);
    setIsAuthenticated(false);
    setToast("");
  }

  function resetSessionData() {
    sessionVersion.current += 1;
    remoteLoadVersion.current += 1;
    saleAttempts.current = createSaleAttemptTracker();
    setIsAuthenticated(false);
    setRemoteMode(false);
    setLoadingRemote(false);
    setCompanyContext(null);
    setSuperAdminProfile(null);
    setAccountantCompanies([]);
    setAccountantAccount(false);
    setProducts([]);
    setDocuments([]);
    setSales([]);
    setCustomers([]);
    setStockMovements([]);
    setFiscalSettings(null);
    setFiscalApiStatus(null);
    setGeneralSettings(null);
    setCompanyUsers([]);
    setCart([]);
    setReceiptSale(null);
    setAutoPrintReceipt(false);
    setConsumerCpf("");
    setGlobalDiscount(0);
    setSearchTerm("");
  }

  async function handleLogout() {
    if (supabase) {
      const { error } = await supabase.auth.signOut();
      if (error) { setToast(error.message); return; }
    }
    resetSessionData();
  }

  async function handleCreateRetailer(input: {
    email: string;
    password: string;
    razaoSocial: string;
    nomeFantasia: string;
    cnpj: string;
  }) {
    try {
      const result = await createRetailerAccount(input);
      if (result.needsEmailConfirmation) {
        setToast("Conta criada. Confirme o e-mail e faça login para ativar a empresa.");
        return;
      }
      setIsAuthenticated(true);
      await refreshRemoteData();
      setToast("Revendedor criado com isolamento multiempresa ativo.");
    } catch (error) {
      setToast(error instanceof Error ? error.message : "Falha ao criar revendedor.");
    }
  }

  async function handleCreateCompany(input: { razaoSocial: string; nomeFantasia: string; cnpj: string }) {
    try {
      await createCompanyForCurrentUser(input);
      await refreshRemoteData();
      setToast("Empresa criada. Seus dados já estão isolados por RLS.");
    } catch (error) {
      setToast(error instanceof Error ? error.message : "Falha ao criar empresa.");
    }
  }

  function addToCart(product: Product) {
    if (!product.ativo) return setToast("Produto inativo não pode ser vendido.");
    if (!allowNegativeStock && product.estoqueAtual <= 0) return setToast("Estoque indisponível para este produto.");
    if (!product.precoVenda || product.precoVenda <= 0) return setToast("Produto sem preço válido.");

    setCart((current) => {
      const existing = current.find((item) => item.product.id === product.id);
      if (existing) {
        if (!allowNegativeStock && existing.quantidade + 1 > product.estoqueAtual) {
          setToast("Quantidade maior que o estoque disponível.");
          return current;
        }
        return current.map((item) =>
          item.product.id === product.id ? { ...item, quantidade: item.quantidade + 1 } : item
        );
      }
      return [...current, { product, quantidade: 1, desconto: 0 }];
    });
  }

  function updateQuantity(productId: string, quantidade: number) {
    setCart((current) =>
      current
        .map((item) => {
          if (item.product.id !== productId) return item;
          const normalized = Math.max(1, quantidade);
          const next = allowNegativeStock ? normalized : Math.min(normalized, item.product.estoqueAtual);
          return { ...item, quantidade: next };
        })
        .filter((item) => item.quantidade > 0)
    );
  }

  function updateItemDiscount(productId: string, desconto: number) {
    setCart((current) =>
      current.map((item) => {
        if (item.product.id !== productId) return item;
        const itemTotal = item.product.precoVenda * item.quantidade;
        return { ...item, desconto: Math.max(0, Math.min(desconto, itemTotal)) };
      })
    );
  }

  function removeFromCart(productId: string) {
    setCart((current) => current.filter((item) => item.product.id !== productId));
  }

  function validateSale() {
    if (!cart.length) return "Adicione pelo menos um produto para vender.";
    if (cart.some((item) => item.quantidade <= 0)) return "Quantidade deve ser maior que zero.";
    if (!allowNegativeStock && cart.some((item) => item.quantidade > item.product.estoqueAtual)) return "Há item acima do estoque disponível.";
    if (cart.some((item) => item.product.precoVenda <= 0)) return "Há produto sem preço válido.";
    if (discountTotal > subtotal) return "Desconto não pode ser maior que o total.";
    if (generalSettings?.exigirCpfAcimaDe !== undefined && cartTotal >= generalSettings.exigirCpfAcimaDe && !consumerCpf.trim()) {
      return `CPF do consumidor obrigatório acima de ${formatMoney(generalSettings.exigirCpfAcimaDe)}.`;
    }
    return "";
  }

  function buildSaleReceiptSnapshot(vendaId: string, statusFiscal: FiscalStatus, usuarioId = "demo"): SaleRecord {
    const now = new Date();
    return {
      id: vendaId,
      numero: vendaId,
      data: now.toLocaleString("pt-BR"),
      createdAt: now.toISOString(),
      usuarioId,
      clienteCpf: consumerCpf || undefined,
      subtotal,
      descontoTotal: discountTotal,
      total: cartTotal,
      formaPagamento: paymentMethod,
      statusVenda: "FINALIZADA",
      statusFiscal,
      estoqueBaixado: decreaseStockOnSale,
      itens: cart.map((item) => ({
        id: crypto.randomUUID(),
        produtoId: item.product.id,
        codigo: item.product.codigo,
        codigoBarras: item.product.codigoBarras,
        descricao: item.product.descricao,
        quantidade: item.quantidade,
        valorUnitario: item.product.precoVenda,
        desconto: item.desconto,
        total: item.product.precoVenda * item.quantidade - item.desconto,
        ncm: item.product.ncm,
        cfop: item.product.cfop,
        csosn: item.product.csosn,
        cst: item.product.cst
      }))
    };
  }

  async function finishSale(emitFiscal: boolean) {
    if (finalizingSale.current) return;
    if (emitFiscal && !canEdit(companyContext?.perfil, "nfce", companyContext?.permissoesNegadas)) {
      setToast("Seu acesso não permite emitir NFC-e.");
      return;
    }
    const error = validateSale();
    if (error) {
      setToast(error);
      return;
    }

    const hasFiscalGap = cart.some((item) => !item.product.ncm || !item.product.cfop || (!item.product.csosn && !item.product.cst));
    if (emitFiscal && hasFiscalGap) {
      setToast("NFC-e bloqueada: existe produto sem dados fiscais mínimos.");
      return;
    }

    if (remoteMode && companyContext) {
      const licenseMessage = licenseBlockMessage(companyContext);
      if (licenseMessage) {
        setToast(`Venda bloqueada: ${licenseMessage}`);
        return;
      }

      finalizingSale.current = true;
      const version = sessionVersion.current;
      try {
        const request = {
          empresaId: companyContext.empresaId,
          cart,
          clienteCpf: consumerCpf,
          formaPagamento: paymentMethod,
          descontoTotal: globalDiscount
        };
        const signature = {
          empresaId: request.empresaId,
          clienteCpf: request.clienteCpf.trim(),
          formaPagamento: request.formaPagamento,
          descontoTotal: request.descontoTotal,
          itens: cart.map((item) => ({ produtoId: item.product.id, quantidade: item.quantidade, desconto: item.desconto }))
            .sort((a, b) => a.produtoId.localeCompare(b.produtoId))
        };
        const vendaId = await finalizeRemoteSale({ ...request, operacaoId: saleAttempts.current.keyFor(signature) });
        if (version !== sessionVersion.current) return;
        saleAttempts.current.confirm(signature);
        const saleReceipt = buildSaleReceiptSnapshot(vendaId, "NAO_EMITIDA", companyContext.perfil);

        setAutoPrintReceipt(false);
        setReceiptSale(saleReceipt);
        setCart([]);
        setGlobalDiscount(0);
        setConsumerCpf("");
        let fiscalMessage = "";
        if (emitFiscal) {
          try {
            const result = await handleEmitInvoice(saleReceipt);
            setReceiptSale({ ...saleReceipt, statusFiscal: result.status });
            fiscalMessage = `Venda salva. NFC-e: ${result.status}${result.motivo ? ` · ${result.motivo}` : ""}.`;
          } catch (cause) {
            fiscalMessage = `Venda salva. ${cause instanceof Error ? cause.message : "Falha na emissão."} Acompanhe em Emissão de Notas.`;
          }
        }
        if (receiptPrintSettings.automatico) setAutoPrintReceipt(true);
        await refreshRemoteData();
        setToast(fiscalMessage || "Venda salva com sucesso.");
      } catch (remoteError) {
        setToast(remoteError instanceof Error ? remoteError.message : "Falha ao finalizar venda.");
      } finally {
        finalizingSale.current = false;
      }
      return;
    }

    const vendaId = `VD-${Math.floor(1100 + Math.random() * 500)}`;
    const saleRecord = buildSaleReceiptSnapshot(vendaId, emitFiscal ? "ENVIANDO" : "NAO_EMITIDA");
    if (decreaseStockOnSale) {
      setProducts((current) =>
        current.map((product) => {
          const item = cart.find((cartItem) => cartItem.product.id === product.id);
          if (!item) return product;
          return { ...product, estoqueAtual: product.estoqueAtual - item.quantidade };
        })
      );
    }

    setDocuments((current) => [
      {
        id: crypto.randomUUID(),
        venda: vendaId,
        data: new Date().toLocaleString("pt-BR"),
        createdAt: new Date().toISOString(),
        cliente: consumerCpf ? "Consumidor identificado" : "Consumidor não identificado",
        cpf: consumerCpf || undefined,
        total: cartTotal,
        status: emitFiscal ? "ENVIANDO" : "NAO_EMITIDA",
        formaPagamento: paymentMethod
      },
      ...current
    ]);
    setSales((current) => [
      saleRecord,
      ...current
    ]);

    setAutoPrintReceipt(receiptPrintSettings.automatico);
    setReceiptSale(saleRecord);
    setCart([]);
    setGlobalDiscount(0);
    setConsumerCpf("");
    setToast(emitFiscal ? "Venda confirmada. Emissão NFC-e deve seguir pela Edge Function." : "Venda finalizada sem emissão fiscal.");
  }

  async function handleEmitInvoice(sale: SaleRecord): Promise<FiscalEmissionResult> {
    if (!remoteMode || !companyContext) throw new Error("Entre na conta da empresa para emitir uma NFC-e.");
    if (!canEdit(companyContext.perfil, "nfce", companyContext.permissoesNegadas)) throw new Error("Seu acesso não permite emitir notas fiscais.");
    const blocked = licenseBlockMessage(companyContext);
    if (blocked) throw new Error(blocked);
    const issues = [...fiscalSetupIssues(fiscalSettings, fiscalApiStatus), ...saleFiscalIssues(sale)];
    if (issues.length) throw new Error(issues.join(" "));

    try {
      const { data, error } = await invokeFiscalFunction<{
        data?: { status: FiscalStatus; numero?: string; chave_acesso?: string; protocolo?: string; motivo_rejeicao?: string };
      }>(sale.statusFiscal === "REJEITADA" || sale.documentoStatus === "REJEITADA" ? "reenviar-nfce" : "emitir-nfce", { venda_id: sale.id });
      if (error) throw error;
      if (!data?.data?.status) throw new Error("A emissão não retornou um status. Consulte o histórico fiscal antes de tentar novamente.");
      const invoice = data.data;
      if (invoice.status === "AUTORIZADA" && (!invoice.chave_acesso || !invoice.protocolo)) {
        throw new Error("Retorno fiscal sem chave ou protocolo. Consulte o status da nota antes de tentar novamente.");
      }
      return { status: invoice.status, numero: invoice.numero, chave: invoice.chave_acesso, protocolo: invoice.protocolo, motivo: invoice.motivo_rejeicao };
    } finally {
      await refreshRemoteData(companyContext.empresaId);
    }
  }

  async function handleCorrectSaleFiscalItem(sale: SaleRecord, item: SaleItemRecord, form: FiscalOutputForm, reason: string) {
    if (!remoteMode || !companyContext || companyContext.perfil !== "admin"
      || !canEdit(companyContext.perfil, "fiscal", companyContext.permissoesNegadas)
      || !canEdit(companyContext.perfil, "nfce", companyContext.permissoesNegadas)) {
      throw new Error("Somente admin com permissões fiscal e de NFC-e pode corrigir esta venda.");
    }
    const blocked = licenseBlockMessage(companyContext);
    if (blocked) throw new Error(blocked);
    const issues = fiscalOutputIssues(form);
    if (issues.length) throw new Error(`Dados fiscais pendentes: ${issues.join("; ")}.`);
    await correctRemoteSaleItemFiscal({
      empresaId: companyContext.empresaId, saleId: sale.id, itemId: item.id,
      expectedRevision: item.revisaoFiscal ?? 0, form, reason
    });
    await refreshRemoteData(companyContext.empresaId);
    setToast("Snapshot fiscal do item corrigido e auditado. Revise novamente antes de emitir.");
  }

  async function triggerFiscalAction(action: "consultar-nfce" | "cancelar-nfce", document: FiscalDocument) {
    let reason = "";
    if (action === "cancelar-nfce") {
      if (!["admin", "gerente"].includes(companyContext?.perfil ?? "") || !canEdit(companyContext?.perfil, "nfce", companyContext?.permissoesNegadas)) {
        setToast("Seu cargo não permite cancelar notas fiscais.");
        return;
      }
      reason = window.prompt("Motivo do cancelamento da NFC-e (mínimo de 15 caracteres):")?.trim() ?? "";
      if (!reason) return;
      if (reason.length < 15) {
        setToast("Informe um motivo com pelo menos 15 caracteres.");
        return;
      }
    }
    const payload =
      action === "cancelar-nfce"
        ? { documento_fiscal_id: document.id, motivo: reason }
        : { documento_fiscal_id: document.id };

    const { error } = await invokeFiscalFunction(action, payload);
    await refreshRemoteData();
    setToast(error ? error.message : "Histórico fiscal atualizado.");
  }

  async function handleFiscalFiles(document: FiscalDocument) {
    const { data, error } = await invokeFiscalFunction<{
      data?: {
        xml_url?: string | null;
        danfe_url?: string | null;
        expires_in?: number;
      };
    }>("fiscal-document-files", { documento_fiscal_id: document.id });

    if (error) {
      setToast(error.message);
      return;
    }

    const files = data?.data;
    const urls = [files?.danfe_url, files?.xml_url].filter(Boolean) as string[];
    if (!urls.length) {
      setToast("XML/DANFE ainda nao disponiveis para esta NFC-e.");
      return;
    }

    urls.forEach((url) => window.open(url, "_blank", "noopener,noreferrer"));
    setToast(`Link assinado gerado por ${files?.expires_in ?? 300} segundos.`);
  }

  async function handleCancelSale(sale: SaleRecord, motivo: string) {
    if (sale.statusFiscal === "AUTORIZADA" || sale.statusFiscal === "ENVIANDO" || sale.statusFiscal === "CONTINGENCIA") {
      setToast("Cancele/consulte a NFC-e antes de estornar esta venda.");
      return;
    }

    if (remoteMode) {
      try {
        await cancelRemoteSale({ vendaId: sale.id, motivo, estornarEstoque: restoreStockOnCancel });
        await refreshRemoteData();
        setToast(restoreStockOnCancel ? "Venda cancelada e estoque estornado com histórico." : "Venda cancelada sem estorno automático de estoque.");
      } catch (error) {
        setToast(error instanceof Error ? error.message : "Falha ao cancelar venda.");
      }
      return;
    }

    setSales((current) =>
      current.map((item) =>
        item.id === sale.id
          ? {
              ...item,
              statusVenda: "CANCELADA",
              estoqueBaixado: restoreStockOnCancel ? false : item.estoqueBaixado,
              canceladoEm: new Date().toLocaleString("pt-BR"),
              motivoCancelamento: motivo
            }
          : item
      )
    );
    if (sale.estoqueBaixado && restoreStockOnCancel) {
      setProducts((current) =>
        current.map((product) => {
          const saleItem = sale.itens.find((item) => item.produtoId === product.id);
          return saleItem ? { ...product, estoqueAtual: product.estoqueAtual + saleItem.quantidade } : product;
        })
      );
    }
    setToast(restoreStockOnCancel ? "Venda demo cancelada e estoque estornado." : "Venda demo cancelada sem estorno automático.");
  }

  async function handleSettleSaleStock(sale: SaleRecord) {
    if (sale.statusVenda === "CANCELADA") {
      setToast("Venda cancelada não permite baixa de estoque.");
      return;
    }

    if (sale.estoqueBaixado) {
      setToast("Estoque desta venda já foi baixado.");
      return;
    }

    if (remoteMode) {
      try {
        await settleRemoteSaleStock(sale.id);
        await refreshRemoteData();
        setToast("Estoque da venda baixado com histórico.");
      } catch (error) {
        setToast(error instanceof Error ? error.message : "Falha ao baixar estoque da venda.");
      }
      return;
    }

    if (!allowNegativeStock) {
      const insufficient = sale.itens.find((item) => {
        const product = products.find((candidate) => candidate.id === item.produtoId);
        return !product || product.estoqueAtual < item.quantidade;
      });

      if (insufficient) {
        setToast(`Estoque insuficiente para ${insufficient.descricao}.`);
        return;
      }
    }

    setProducts((current) =>
      current.map((product) => {
        const saleItem = sale.itens.find((item) => item.produtoId === product.id);
        return saleItem ? { ...product, estoqueAtual: product.estoqueAtual - saleItem.quantidade } : product;
      })
    );
    setSales((current) => current.map((item) => (item.id === sale.id ? { ...item, estoqueBaixado: true } : item)));
    setToast("Estoque da venda demo baixado.");
  }

  function buildLocalProduct(input: Omit<ProductInput, "empresaId">): Product {
    return {
      id: crypto.randomUUID(),
      codigo: input.codigo,
      codigoBarras: input.codigoBarras ?? "",
      descricao: input.descricao,
      categoria: input.categoria ?? "",
      marca: input.marca ?? "",
      precoCusto: input.precoCusto,
      precoVenda: input.precoVenda,
      margem: input.precoCusto > 0 ? ((input.precoVenda - input.precoCusto) / input.precoCusto) * 100 : 0,
      estoqueAtual: input.estoqueAtual,
      estoqueMinimo: input.estoqueMinimo,
      unidade: input.unidade,
      ncm: input.ncm,
      cest: input.cest,
      cfop: input.cfop,
      origem: input.origem,
      csosn: input.csosn,
      cst: input.cst,
      aliquotaIcms: input.aliquotaIcms,
      ativo: true
    };
  }

  async function handleCreateProduct(input: Omit<ProductInput, "empresaId">): Promise<boolean> {
    if (remoteMode && companyContext) {
      const licenseMessage = licenseBlockMessage(companyContext);
      if (licenseMessage) {
        setToast(`Cadastro bloqueado: ${licenseMessage}`);
        return false;
      }
      if (!licenseCanCreateProduct(companyContext)) {
        setToast("Cadastro bloqueado: limite de produtos atingido para o plano contratado.");
        return false;
      }

      try {
        const product = await createRemoteProduct({ ...input, empresaId: companyContext.empresaId });
        setProducts((current) => [product, ...current]);
        setToast("Produto cadastrado com segurança fiscal.");
        return true;
      } catch (error) {
        setToast(error instanceof Error ? error.message : "Falha ao cadastrar produto.");
        return false;
      }
    }

    const product: Product = {
      id: crypto.randomUUID(),
      codigo: input.codigo,
      codigoBarras: input.codigoBarras ?? "",
      descricao: input.descricao,
      categoria: input.categoria ?? "",
      marca: input.marca ?? "",
      precoCusto: input.precoCusto,
      precoVenda: input.precoVenda,
      margem: input.precoCusto > 0 ? ((input.precoVenda - input.precoCusto) / input.precoCusto) * 100 : 0,
      estoqueAtual: input.estoqueAtual,
      estoqueMinimo: input.estoqueMinimo,
      unidade: input.unidade,
      ncm: input.ncm,
      cest: input.cest,
      cfop: input.cfop,
      origem: input.origem,
      csosn: input.csosn,
      cst: input.cst,
      aliquotaIcms: input.aliquotaIcms,
      ativo: true
    };
    setProducts((current) => [buildLocalProduct(input), ...current]);
    setToast("Produto cadastrado no modo demonstração.");
    return true;
  }

  async function handleEditProduct(input: Omit<ProductEditInput, "empresaId" | "productId">): Promise<boolean> {
    const product = products.find((item) => item.id === editingProductId);
    if (!product) return false;
    if (!canEdit(companyContext?.perfil, "products", companyContext?.permissoesNegadas) || !licenseCanOperate(companyContext)) {
      setToast("Seu acesso não permite editar produtos.");
      return false;
    }
    try {
      const updated = remoteMode && companyContext
        ? await updateRemoteProduct({ ...input, empresaId: companyContext.empresaId, productId: product.id })
        : {
          ...product, ...input,
          codigo: input.codigo.trim(), descricao: input.descricao.trim(), unidade: input.unidade.trim().toUpperCase(),
          margem: input.precoCusto > 0 ? ((input.precoVenda - input.precoCusto) / input.precoCusto) * 100 : 0
        };
      setProducts((current) => current.map((item) => item.id === product.id ? updated : item));
      setCart((current) => current.map((item) => item.product.id === product.id ? { ...item, product: updated } : item));
      setEditingProductId(null);
      setToast("Produto atualizado.");
      return true;
    } catch (error) {
      setToast(error instanceof Error ? error.message : "Falha ao editar produto.");
      return false;
    }
  }

  async function handleImportProducts(inputs: Omit<ProductInput, "empresaId">[]) {
    if (!inputs.length) return setToast("Nenhum produto válido para importar.");

    if (remoteMode && companyContext) {
      const licenseMessage = licenseBlockMessage(companyContext);
      if (licenseMessage) return setToast(`Importação bloqueada: ${licenseMessage}`);
      const available = Math.max(0, (companyContext.license?.limiteProdutos ?? 0) - (companyContext.license?.produtosAtivos ?? products.length));
      if (inputs.length > available) {
        return setToast(`Importação bloqueada: o plano permite mais ${available} produto(s) ativos.`);
      }

      try {
        const imported = await createRemoteProducts(inputs.map((input) => ({ ...input, empresaId: companyContext.empresaId })));
        setProducts((current) => [...imported, ...current]);
        await refreshRemoteData();
        setToast(`${imported.length} produto(s) importado(s) com sucesso.`);
      } catch (error) {
        setToast(error instanceof Error ? error.message : "Falha ao importar produtos.");
      }
      return;
    }

    setProducts((current) => [...inputs.map(buildLocalProduct), ...current]);
    setToast(`${inputs.length} produto(s) importado(s) no modo demonstração.`);
  }

  async function handleImportInvoiceProducts(items: InvoiceProductImportInput[]) {
    if (!items.length) return setToast("Informe o valor de venda dos produtos da nota.");

    const newItems = items.filter((item) => !item.produtoId);
    const existingItems = items.filter((item) => item.produtoId);

    if (remoteMode && companyContext) {
      const licenseMessage = licenseBlockMessage(companyContext);
      if (licenseMessage) return setToast(`Entrada bloqueada: ${licenseMessage}`);
      const available = Math.max(0, (companyContext.license?.limiteProdutos ?? 0) - (companyContext.license?.produtosAtivos ?? products.length));
      if (newItems.length > available) return setToast(`Entrada bloqueada: o plano permite mais ${available} produto(s) ativos.`);

      try {
        if (newItems.length) {
          await createRemoteProducts(
            newItems.map((item) => ({
              empresaId: companyContext.empresaId,
              codigo: item.codigo,
              codigoBarras: item.codigoBarras,
              descricao: item.descricao,
              categoria: "Importado NF-e",
              marca: "",
              precoCusto: item.valorUnitario,
              precoVenda: item.precoVenda,
              estoqueAtual: item.quantidade,
              estoqueMinimo: 0,
              unidade: item.unidade || "UN",
              ...emptyFiscalFields(item.ncm),
              aliquotaIcms: undefined,
              unidadeComercialFiscal: item.unidade || "UN"
            }))
          );
        }

        for (const item of existingItems) {
          if (!item.produtoId) continue;
          await updateRemoteProductPricing({
            productId: item.produtoId,
            precoCusto: item.valorUnitario,
            precoVenda: item.precoVenda
          });
          await createRemoteStockMovement({
            empresaId: companyContext.empresaId,
            produtoId: item.produtoId,
            tipo: "ENTRADA_MANUAL",
            quantidade: item.quantidade,
            valorUnitario: item.valorUnitario,
            valorTotal: item.valorTotal,
            documentoOrigem: item.documentoOrigem,
            observacao: `Entrada por nota e atualização de preço de venda${item.documentoOrigem ? ` ${item.documentoOrigem}` : ""}: ${item.codigo} - ${item.descricao}`
          });
        }

        await refreshRemoteData();
        setToast(`${newItems.length} produto(s) criado(s) e ${existingItems.length} produto(s) atualizado(s).`);
      } catch (error) {
        setToast(error instanceof Error ? error.message : "Falha ao importar nota em produtos.");
      }
      return;
    }

    setProducts((current) => {
      const updated = current.map((product) => {
        const item = existingItems.find((candidate) => candidate.produtoId === product.id);
        return item ? { ...product, precoCusto: item.valorUnitario, precoVenda: item.precoVenda, estoqueAtual: product.estoqueAtual + item.quantidade } : product;
      });
      const created = newItems.map((item) =>
        buildLocalProduct({
          codigo: item.codigo,
          codigoBarras: item.codigoBarras,
          descricao: item.descricao,
          categoria: "Importado NF-e",
          marca: "",
          precoCusto: item.valorUnitario,
          precoVenda: item.precoVenda,
          estoqueAtual: item.quantidade,
          estoqueMinimo: 0,
          unidade: item.unidade || "UN",
          ...emptyFiscalFields(item.ncm),
          aliquotaIcms: undefined,
          unidadeComercialFiscal: item.unidade || "UN"
        })
      );
      return [...created, ...updated];
    });
    setToast(`${newItems.length} produto(s) criado(s) e ${existingItems.length} produto(s) atualizado(s) no modo demonstração.`);
  }

  async function handleToggleProduct(product: Product) {
    if (remoteMode) {
      if (!licenseCanOperate(companyContext)) return setToast(`Alteração bloqueada: ${licenseBlockMessage(companyContext)}`);
      if (!product.ativo && !licenseCanCreateProduct(companyContext)) {
        return setToast("Ativação bloqueada: limite de produtos atingido para o plano contratado.");
      }

      try {
        const updated = await setRemoteProductActive(product.id, !product.ativo);
        setProducts((current) => current.map((item) => (item.id === updated.id ? updated : item)));
        setToast(updated.ativo ? "Produto ativado." : "Produto inativado.");
      } catch (error) {
        setToast(error instanceof Error ? error.message : "Falha ao atualizar produto.");
      }
      return;
    }

    setProducts((current) => current.map((item) => (item.id === product.id ? { ...item, ativo: !item.ativo } : item)));
  }

  async function handleCreateCustomer(input: Omit<Customer, "id">) {
    if (remoteMode && companyContext) {
      const licenseMessage = licenseBlockMessage(companyContext);
      if (licenseMessage) return setToast(`Cadastro bloqueado: ${licenseMessage}`);

      try {
        const customer = await createRemoteCustomer({ ...input, empresaId: companyContext.empresaId });
        setCustomers((current) => [customer, ...current]);
        setToast("Cliente cadastrado.");
      } catch (error) {
        setToast(error instanceof Error ? error.message : "Falha ao cadastrar cliente.");
      }
      return;
    }

    setCustomers((current) => [{ ...input, id: crypto.randomUUID() }, ...current]);
  }

  async function handleCreateStockMovement(input: {
    produtoId: string;
    tipo: string;
    quantidade: number;
    observacao?: string;
    valorUnitario?: number;
    valorTotal?: number;
    documentoOrigem?: string;
  }): Promise<boolean> {
    if (!companyContext || !remoteMode) {
      setToast("Movimentação de estoque exige Supabase conectado.");
      return false;
    }

    if (!canEdit(companyContext.perfil, "stock", companyContext.permissoesNegadas) || !licenseCanOperate(companyContext)) {
      setToast("Movimentação de estoque não permitida para este acesso ou licença.");
      return false;
    }

    try {
      await createRemoteStockMovement({ ...input, empresaId: companyContext.empresaId });
      await refreshRemoteData();
      setToast("Estoque movimentado com histórico.");
      setStockEntryProductId(null);
      return true;
    } catch (error) {
      setToast(error instanceof Error ? error.message : "Falha ao movimentar estoque.");
      return false;
    }
  }

  async function handleImportStockXml(items: StockXmlMovementInput[]) {
    if (!items.length) {
      setToast("Nenhum item do XML foi vinculado a produto cadastrado.");
      return;
    }

    if (!companyContext || !remoteMode) {
      setToast("Importação de XML no estoque exige Supabase conectado.");
      return;
    }

    if (!licenseCanOperate(companyContext)) return setToast(`Importação bloqueada: ${licenseBlockMessage(companyContext)}`);

    try {
      for (const item of items) {
        await createRemoteStockMovement({
          empresaId: companyContext.empresaId,
          produtoId: item.produtoId,
          tipo: "ENTRADA_MANUAL",
          quantidade: item.quantidade,
          valorUnitario: item.valorUnitario,
          valorTotal: item.valorTotal,
          documentoOrigem: item.documentoOrigem,
          observacao: `Entrada por XML NF-e${item.documentoOrigem ? ` ${item.documentoOrigem}` : ""}: ${item.codigo} - ${item.descricao}`
        });
      }

      await refreshRemoteData();
      setToast(`${items.length} item(ns) importado(s) do XML para o estoque.`);
    } catch (error) {
      setToast(error instanceof Error ? error.message : "Falha ao importar XML no estoque.");
    }
  }

  async function handleSaveFiscalSettings(input: {
    ambiente: "homologacao" | "producao";
    serieNfce: string;
    proximoNumeroNfce: number;
  }) {
    if (!companyContext) {
      setToast("Empresa não carregada.");
      return;
    }

    try {
      const settings = await saveFiscalSettings({ ...input, empresaId: companyContext.empresaId });
      setFiscalSettings(settings);
      setToast("Configuração fiscal salva com segurança.");
    } catch (error) {
      setToast(error instanceof Error ? error.message : "Falha ao salvar configuração fiscal.");
    }
  }

  async function handleSaveFocusToken(token: string) {
    if (!companyContext) return false;
    try {
      await saveFocusHomologationToken(companyContext.empresaId, token);
      setFiscalApiStatus(await loadFiscalApiStatus(companyContext.empresaId));
      setToast("Token de homologação da Focus configurado para esta empresa.");
      return true;
    } catch (error) {
      setToast(error instanceof Error ? error.message : "Falha ao configurar o token Focus.");
      return false;
    }
  }

  async function handleSaveFocusReceivedToken(token: string) {
    if (!companyContext) return false;
    try {
      await saveFocusReceivedToken(companyContext.empresaId, token);
      setFiscalApiStatus(await loadFiscalApiStatus(companyContext.empresaId));
      setToast("Token de produção para NF-e recebidas salvo.");
      return true;
    } catch (error) {
      setToast(error instanceof Error ? error.message : "Falha ao configurar o token de recebimento.");
      return false;
    }
  }

  async function handleSaveFiscalOutput(productId: string, form: FiscalOutputForm) {
    if (!companyContext || !canEdit(companyContext.perfil, "fiscal", companyContext.permissoesNegadas)
      || !canEdit(companyContext.perfil, "products", companyContext.permissoesNegadas)) {
      setToast("Seu acesso não permite alterar a tributação de saída.");
      return false;
    }
    if (!licenseCanOperate(companyContext)) {
      setToast(licenseBlockMessage(companyContext));
      return false;
    }
    const issues = fiscalOutputIssues(form);
    if (issues.length) {
      setToast(`Dados fiscais pendentes: ${issues.join("; ")}.`);
      return false;
    }
    const values = {
      ncm: form.ncm, cest: form.cest, cfop: form.cfop, origem: form.origem,
      csosn: form.csosn, cst: form.cst,
      aliquotaIcms: form.aliquotaIcms ? Number(form.aliquotaIcms) : undefined,
      unidadeComercialFiscal: form.unidadeComercialFiscal,
      pisSituacaoTributaria: form.pisSituacaoTributaria,
      cofinsSituacaoTributaria: form.cofinsSituacaoTributaria,
      pisAliquotaPorcentual: form.pisAliquotaPorcentual ? Number(form.pisAliquotaPorcentual) : undefined,
      cofinsAliquotaPorcentual: form.cofinsAliquotaPorcentual ? Number(form.cofinsAliquotaPorcentual) : undefined,
      fiscalSaidaObservacao: form.fiscalSaidaObservacao.trim()
    };
    try {
      const updated = remoteMode
        ? await updateRemoteProductFiscalOutput({ empresaId: companyContext.empresaId, productId, ...values })
        : { ...products.find((product) => product.id === productId)!, ...values };
      setProducts((current) => current.map((product) => product.id === productId ? updated : product));
      setToast("Tributação de saída salva para este produto. Vendas anteriores não foram alteradas.");
      return true;
    } catch (error) {
      setToast(error instanceof Error ? error.message : "Falha ao salvar tributação de saída.");
      return false;
    }
  }

  async function handleUploadFiscalCertificate(file: File, password: string) {
    if (!companyContext) {
      setToast("Empresa não carregada.");
      return false;
    }
    try {
      await uploadFiscalCertificate(companyContext.empresaId, file, password);
      setFiscalSettings(await loadFiscalSettings(companyContext.empresaId));
      setToast("Certificado enviado. A validação para emissão fiscal ainda está pendente.");
      return true;
    } catch (error) {
      setToast(error instanceof Error ? error.message : "Falha ao enviar certificado.");
      return false;
    }
  }

  async function handleUpdateCompanyProfile(input: {
    razaoSocial: string;
    nomeFantasia: string;
    cnpj: string;
    inscricaoEstadual?: string;
    regimeTributario: string;
    uf: string;
    municipio: string;
    endereco?: string;
  }) {
    if (!companyContext) {
      setToast("Empresa nao carregada.");
      return;
    }

    try {
      await updateCompanyProfile({ ...input, empresaId: companyContext.empresaId });
      await refreshRemoteData();
      setToast("Empresa atualizada com RLS multiempresa ativo.");
    } catch (error) {
      setToast(error instanceof Error ? error.message : "Falha ao atualizar empresa.");
    }
  }

  async function handleCreateCompanyUser(input: { email: string; nome?: string; perfil: string; password?: string }) {
    if (!companyContext) return setToast("Empresa não carregada.");
    const licenseMessage = licenseBlockMessage(companyContext);
    if (licenseMessage) return setToast(`Usuário bloqueado: ${licenseMessage}`);
    if (!licenseCanCreateUser(companyContext)) return setToast("Usuário bloqueado: limite de usuários atingido para o plano contratado.");

    try {
      const result: any = await createCompanyUser({ ...input, empresaId: companyContext.empresaId });
      setCompanyUsers(await loadCompanyUsers(companyContext.empresaId));
      setToast(`Usuário criado. Senha temporária: ${result?.temporary_password ?? "definida manualmente"}`);
    } catch (error) {
      setToast(error instanceof Error ? error.message : "Falha ao criar usuário.");
    }
  }

  async function handleUpdateCompanyUser(input: { usuariosEmpresasId: string; perfil?: string; ativo?: boolean }) {
    if (!companyContext) return setToast("Empresa não carregada.");
    try {
      await updateCompanyUser({ ...input, empresaId: companyContext.empresaId });
      setCompanyUsers(await loadCompanyUsers(companyContext.empresaId));
      setToast("Acesso atualizado.");
    } catch (error) {
      setToast(error instanceof Error ? error.message : "Falha ao atualizar acesso.");
    }
  }

  async function handleSaveGeneralSettings(input: Omit<GeneralSettings, "empresaId">) {
    if (!companyContext) return setToast("Empresa não carregada.");

    try {
      const settings = await saveGeneralSettings({ ...input, empresaId: companyContext.empresaId });
      setGeneralSettings(settings);
      setToast("Configurações gerais salvas para produção.");
    } catch (error) {
      setToast(error instanceof Error ? error.message : "Falha ao salvar configurações gerais.");
    }
  }

  function handleUpdateReceiptPrintSettings(settings: ReceiptPrintSettings) {
    if (!saveReceiptPrintSettings(companyContext?.empresaId ?? "demo", settings)) {
      setToast("Não foi possível salvar a impressão neste navegador.");
      return;
    }
    setReceiptPrintSettings(settings);
  }

  if (!isSupabaseConfigured && !isDemoModeEnabled) {
    return <ConfigurationErrorScreen />;
  }

  if (passwordRecoveryMode) {
    return <PasswordResetScreen onSubmit={handleUpdatePassword} onCancel={handleCancelPasswordReset} toast={toast} />;
  }

  if (!isAuthenticated) {
    return (
      <LoginScreen
        onLogin={handleLogin}
        onCreateRetailer={handleCreateRetailer}
        onRequestPasswordReset={handleRequestPasswordReset}
        toast={toast}
        domainContext={domainContext}
      />
    );
  }

  if (isSupabaseConfigured && !loadingRemote && domainContext && !companyContext && !superAdminProfile) {
    if (accountantAccount) return <AccountantPortal companies={accountantCompanies} onLogout={handleLogout} />;
    return <DomainAccessScreen domainContext={domainContext} onLogout={handleLogout} toast={toast} />;
  }

  if (isSupabaseConfigured && !loadingRemote && !companyContext && !superAdminProfile) {
    if (accountantAccount) return <AccountantPortal companies={accountantCompanies} onLogout={handleLogout} />;
    return <CreateCompanyScreen onCreateCompany={handleCreateCompany} toast={toast} />;
  }

  const activeLabel = navItems.find((item) => item.id === activeModule)?.label ?? "Dashboard";
  const currentLicenseMessage = licenseBlockMessage(companyContext);
  const canOperateByLicense = licenseCanOperate(companyContext);

  return (
    <div className="app-shell">
      <button className="mobile-menu-button" onClick={() => setMobileMenuOpen(true)} aria-label="Abrir menu">
        <Menu size={20} />
      </button>

        <Sidebar
          activeModule={activeModule}
          collapsed={sidebarCollapsed}
          mobileOpen={mobileMenuOpen}
          isSuperAdmin={Boolean(superAdminProfile)}
          profile={companyContext?.perfil}
        onCloseMobile={() => setMobileMenuOpen(false)}
        onCollapse={() => setSidebarCollapsed((value) => !value)}
            onNavigate={(moduleId) => {
              if (!canAccessModule(companyContext?.perfil, moduleId, Boolean(superAdminProfile))) {
                setToast("Seu perfil não tem acesso a este módulo.");
                return;
              }
              setActiveModule(moduleId);
              setMobileMenuOpen(false);
        }}
      />

      <main className="workspace">
        <header className="topbar">
          <div>
            <span className="eyebrow">Strategic Core Systems</span>
            <h1>{activeLabel}</h1>
          </div>
          <div className="topbar-actions">
            <span className="company-pill">
              <Store size={16} />
              {companyContext?.nomeFantasia ?? "Mercado Central Demo"}
            </span>
            {companyContext?.perfil && <span className="company-pill">{companyContext.perfil}</span>}
            {companyContext?.license && <span className="company-pill">{companyContext.license.planoNome} | {companyContext.license.status}</span>}
            {loadingRemote && <span className="company-pill">Sincronizando</span>}
            <button className="icon-button" aria-label="Notificações">
              <Bell size={18} />
            </button>
            <button className="icon-button" aria-label="Sair" onClick={handleLogout}>
              <LogOut size={18} />
            </button>
          </div>
        </header>

        {toast && (
          <div className="toast" role="status" onAnimationEnd={() => setToast("")}>
            {toast}
          </div>
        )}

        {companyContext?.license && (
          <LicenseBanner license={companyContext.license} message={currentLicenseMessage} />
        )}

        {activeModule === "dashboard" && (
          <Dashboard
            products={products}
            documents={documents}
            customers={customers}
            company={companyContext}
            users={companyUsers}
            fiscalSettings={fiscalSettings}
          />
        )}
        {activeModule === "superadmin" && superAdminProfile && <SuperAdminModule profile={superAdminProfile} />}
        {activeModule === "pdv" && (
          <PdvModule
            products={filteredProducts}
            searchTerm={searchTerm}
            cart={cart}
            subtotal={subtotal}
            discountTotal={discountTotal}
            cartTotal={cartTotal}
            globalDiscount={globalDiscount}
            paymentMethod={paymentMethod}
            consumerCpf={consumerCpf}
            cartVisible={cartVisible}
            onSearch={setSearchTerm}
            onAdd={addToCart}
            onQuantity={updateQuantity}
            onDiscount={updateItemDiscount}
            onRemove={removeFromCart}
            onGlobalDiscount={(value) => setGlobalDiscount(Math.max(0, Math.min(value, subtotal)))}
            onPayment={setPaymentMethod}
            onConsumerCpf={setConsumerCpf}
            onFinish={finishSale}
            onToggleCart={() => setCartVisible((value) => !value)}
            canSell={canEdit(companyContext?.perfil, "sales", companyContext?.permissoesNegadas) && canOperateByLicense}
            canIssue={canEdit(companyContext?.perfil, "nfce", companyContext?.permissoesNegadas) && canOperateByLicense}
            compactMode={generalSettings?.pdvModoCompacto ?? false}
          />
        )}
        {activeModule === "vendas" && (
          <SalesHistoryModule
            sales={sales}
            onCancel={handleCancelSale}
            onSettleStock={handleSettleSaleStock}
            onPrintReceipt={(sale) => { setAutoPrintReceipt(false); setReceiptSale(sale); }}
            restoreStockOnCancel={restoreStockOnCancel}
            canSettleStock={canEdit(companyContext?.perfil, "stock", companyContext?.permissoesNegadas) && canOperateByLicense}
          />
        )}
        {activeModule === "produtos" && (
          <ProductsModule
            products={products}
            empresaId={remoteMode ? companyContext?.empresaId : undefined}
            empresaCnpj={companyContext?.cnpj}
            receivedTokenConfigured={fiscalApiStatus?.receivedTokenConfigured}
            onCreateProduct={handleCreateProduct}
            onEditProduct={(product) => setEditingProductId(product.id)}
            onImportInvoiceProducts={handleImportInvoiceProducts}
            canManage={canEdit(companyContext?.perfil, "products", companyContext?.permissoesNegadas) && canOperateByLicense}
            blockReason={editBlockReason(companyContext?.perfil, "products", companyContext?.permissoesNegadas ?? [], canOperateByLicense)}
            licenseMessage={currentLicenseMessage}
          />
        )}
        {activeModule === "estoque" && (
          <StockModule products={products}
            canEditProduct={canEdit(companyContext?.perfil, "products", companyContext?.permissoesNegadas) && canOperateByLicense}
            canStockEntry={remoteMode && canEdit(companyContext?.perfil, "stock", companyContext?.permissoesNegadas) && canOperateByLicense}
            onEditProduct={(product) => setEditingProductId(product.id)}
            onStockEntry={(product) => setStockEntryProductId(product.id)} />
        )}
        {activeModule === "clientes" && <CustomersModule customers={customers} onCreateCustomer={handleCreateCustomer} canManage={canEdit(companyContext?.perfil, "customers", companyContext?.permissoesNegadas) && canOperateByLicense} />}
        {activeModule === "nfce" && <FiscalEmissionModule
          sales={sales}
          documents={documents}
          settings={fiscalSettings}
          apiStatus={fiscalApiStatus}
          canIssue={canEdit(companyContext?.perfil, "nfce", companyContext?.permissoesNegadas)}
          canConfigure={canEdit(companyContext?.perfil, "fiscal", companyContext?.permissoesNegadas)}
          companyUf={companyContext?.uf}
          onSimulateRule={remoteMode && companyContext ? (productId, date, uf) => simulateFiscalOutputRule(companyContext.empresaId, productId, date, uf) : undefined}
          canCorrect={remoteMode && companyContext?.perfil === "admin" && canEdit(companyContext?.perfil, "fiscal", companyContext?.permissoesNegadas) && canEdit(companyContext?.perfil, "nfce", companyContext?.permissoesNegadas) && canOperateByLicense}
          blockReason={currentLicenseMessage}
          refreshing={loadingRemote}
          onRefresh={() => refreshRemoteData()}
          onConfigure={() => setActiveModule("fiscal")}
          onNewSale={() => setActiveModule("pdv")}
          onEmit={handleEmitInvoice}
          onCorrectItem={handleCorrectSaleFiscalItem}
          renderHistory={(onRetry) => <FiscalDocumentsModule documents={documents} onAction={triggerFiscalAction} onFiles={handleFiscalFiles} onRetry={onRetry} canIssue={canEdit(companyContext?.perfil, "nfce", companyContext?.permissoesNegadas) && canOperateByLicense} canCancel={["admin", "gerente"].includes(companyContext?.perfil ?? "") && canEdit(companyContext?.perfil, "nfce", companyContext?.permissoesNegadas)} />}
        />}
        {activeModule === "relatorios" && <ReportsExportModule documents={documents} products={products} sales={sales} />}
        {activeModule === "fiscal" && <div className="fiscal-settings-workspace">
          <div className="fiscal-tabs" role="tablist" aria-label="Configurações fiscais">
            <button type="button" role="tab" aria-selected={fiscalSettingsTab === "emissor"} className={fiscalSettingsTab === "emissor" ? "active" : ""} onClick={() => setFiscalSettingsTab("emissor")}>Emissor e integração</button>
            <button type="button" role="tab" aria-selected={fiscalSettingsTab === "saida"} className={fiscalSettingsTab === "saida" ? "active" : ""} onClick={() => setFiscalSettingsTab("saida")}>Tributação de saída</button>
            <button type="button" role="tab" aria-selected={fiscalSettingsTab === "regras"} className={fiscalSettingsTab === "regras" ? "active" : ""} onClick={() => setFiscalSettingsTab("regras")}>Perfis e regras</button>
          </div>
          {fiscalSettingsTab === "emissor"
            ? <FiscalSettingsModule settings={fiscalSettings} apiStatus={fiscalApiStatus} onSave={handleSaveFiscalSettings} onSaveToken={handleSaveFocusToken} onSaveReceivedToken={handleSaveFocusReceivedToken} canManage={canEdit(companyContext?.perfil, "fiscal", companyContext?.permissoesNegadas)} />
            : fiscalSettingsTab === "saida"
              ? <FiscalOutputProducts products={products} canManage={canEdit(companyContext?.perfil, "fiscal", companyContext?.permissoesNegadas) && canEdit(companyContext?.perfil, "products", companyContext?.permissoesNegadas) && canOperateByLicense} licenseMessage={currentLicenseMessage} onSave={handleSaveFiscalOutput} />
              : <FiscalRulesWorkbench empresaId={companyContext?.empresaId} products={products} companyUf={companyContext?.uf} companyRegime={companyContext?.regimeTributario} canManage={canEdit(companyContext?.perfil, "fiscal", companyContext?.permissoesNegadas) && canEdit(companyContext?.perfil, "products", companyContext?.permissoesNegadas) && canOperateByLicense} licenseMessage={currentLicenseMessage} onProductAssigned={() => refreshRemoteData(companyContext?.empresaId)} onSaveFiscalOutput={handleSaveFiscalOutput} />}
        </div>}
        {activeModule === "empresa" && <CompanyProfileModule company={companyContext} onSave={handleUpdateCompanyProfile} canManage={companyContext?.perfil === "admin"} />}
        {activeModule === "usuarios" && (
          <UsersModule users={companyUsers} onCreateUser={handleCreateCompanyUser} onUpdateUser={handleUpdateCompanyUser} canManage={canEdit(companyContext?.perfil, "users", companyContext?.permissoesNegadas) && canOperateByLicense} />
        )}
        {activeModule === "gerais" && <ProductionGeneralSettingsModule settings={generalSettings} onSave={handleSaveGeneralSettings} canManage={companyContext?.perfil === "admin"} printSettings={receiptPrintSettings} onUpdatePrintSettings={handleUpdateReceiptPrintSettings} />}
        {editingProductId && products.find((product) => product.id === editingProductId) && (
          <ProductEditDialog key={editingProductId} product={products.find((product) => product.id === editingProductId)!}
            onSave={handleEditProduct} onClose={() => setEditingProductId(null)} />
        )}
        {stockEntryProductId && products.find((product) => product.id === stockEntryProductId) && (
          <StockEntryDialog key={stockEntryProductId} product={products.find((product) => product.id === stockEntryProductId)!}
            onSave={handleCreateStockMovement} onClose={() => setStockEntryProductId(null)} />
        )}
        {receiptSale && <SaleReceiptModal sale={receiptSale} company={companyContext} autoPrint={autoPrintReceipt} paperWidth={receiptPrintSettings.larguraPapel} printerName={receiptPrintSettings.impressora} onClose={() => { setAutoPrintReceipt(false); setReceiptSale(null); }} />}
      </main>
    </div>
  );
}

function LicenseBanner({ license, message }: { license: CompanyContext["license"]; message: string }) {
  if (!license) return null;
  const usageWarning = license.usuariosAtivos >= license.limiteUsuarios || license.produtosAtivos >= license.limiteProdutos;
  const tone = message ? "danger" : usageWarning ? "warning" : "success";

  return (
    <section className={`license-banner ${tone}`}>
      <div>
        <span className="eyebrow">Licença SaaS</span>
        <strong>{license.planoNome} | {license.status}</strong>
        <p>{message || "Operação liberada para venda, cadastros e movimentações."}</p>
      </div>
      <div className="license-banner-metrics">
        <span>Usuários {license.usuariosAtivos}/{license.limiteUsuarios}</span>
        <span>Produtos {license.produtosAtivos}/{license.limiteProdutos}</span>
        <span>Vence {license.vencimento ?? license.fimTeste ?? "sem data"}</span>
      </div>
    </section>
  );
}

function LoginScreen({
  onLogin,
  onCreateRetailer,
  onRequestPasswordReset,
  toast,
  domainContext
}: {
  onLogin: (email: string, password: string) => void;
  onCreateRetailer: (input: {
    email: string;
    password: string;
    razaoSocial: string;
    nomeFantasia: string;
    cnpj: string;
  }) => void;
  onRequestPasswordReset: (email: string) => void;
  toast: string;
  domainContext: DomainResolution | null;
}) {
  const [mode, setMode] = useState<"login" | "signup" | "forgot">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [razaoSocial, setRazaoSocial] = useState("");
  const [nomeFantasia, setNomeFantasia] = useState("");
  const [cnpj, setCnpj] = useState("");

  return (
    <main className="login-page">
      <section className="login-brand">
        <div className="orbital-mark">
          <img src="/strategic-core-mark-tight.png" alt="Strategic Core Systems" />
        </div>
        <div>
          <span className="eyebrow">No Núcleo das Decisões Inteligentes.</span>
          <h1>CoreFlow PDV</h1>
          <p>{domainContext ? `Acesso ${domainContext.nomeFantasia}` : "by Strategic Core Systems"}</p>
        </div>
      </section>

      <form
        className="login-card"
        onSubmit={(event) => {
          event.preventDefault();
          if (mode === "login") {
            onLogin(email, password);
          } else if (mode === "signup") {
            onCreateRetailer({ email, password, razaoSocial, nomeFantasia, cnpj });
          } else {
            onRequestPasswordReset(email);
          }
        }}
      >
        <div className="security-chip">
          <LockKeyhole size={16} />
          {domainContext ? `Domínio ${domainContext.dominio}` : "Ambiente empresarial seguro"}
        </div>
        <h2>{mode === "login" ? "Acesso operacional" : mode === "signup" ? "Nova conta revendedor" : "Recuperar senha"}</h2>
        {mode === "forgot" && <p className="hint">Informe seu e-mail e enviaremos um link seguro para criar uma nova senha.</p>}
        {mode === "signup" && (
          <>
            <label>
              Razão social
              <input value={razaoSocial} onChange={(event) => setRazaoSocial(event.target.value)} required />
            </label>
            <label>
              Nome fantasia
              <input value={nomeFantasia} onChange={(event) => setNomeFantasia(event.target.value)} required />
            </label>
            <label>
              CNPJ
              <input value={cnpj} onChange={(event) => setCnpj(event.target.value)} required />
            </label>
          </>
        )}
        <label>
          E-mail
          <input value={email} onChange={(event) => setEmail(event.target.value)} type="email" autoComplete="email" required />
        </label>
        {mode !== "forgot" && (
          <label>
            Senha
            <input
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              type="password"
              autoComplete={mode === "login" ? "current-password" : "new-password"}
              required
            />
          </label>
        )}
        <button className="primary-button" type="submit">
          {mode === "login" ? "Entrar" : mode === "signup" ? "Criar revendedor" : "Enviar link de recuperação"}
        </button>
        {isPublicSignupEnabled && mode !== "forgot" && (
          <button type="button" className="text-button" onClick={() => setMode(mode === "login" ? "signup" : "login")}>
            {mode === "login" ? "Criar conta de revendedor" : "Já tenho conta"}
          </button>
        )}
        {mode === "login" && (
          <button type="button" className="text-button" onClick={() => setMode("forgot")}>
            Esqueci minha senha
          </button>
        )}
        {mode === "forgot" && (
          <button type="button" className="text-button" onClick={() => setMode("login")}>
            Voltar para o login
          </button>
        )}
        {isDemoModeEnabled && <p className="hint">Modo demonstração local ativo.</p>}
        {toast && <p className="form-error">{toast}</p>}
      </form>
    </main>
  );
}

function PasswordResetScreen({
  onSubmit,
  onCancel,
  toast
}: {
  onSubmit: (password: string) => void;
  onCancel: () => void;
  toast: string;
}) {
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [localError, setLocalError] = useState("");

  return (
    <main className="login-page single-card-login">
      <form
        className="login-card"
        onSubmit={(event) => {
          event.preventDefault();
          if (password.length < 8) {
            setLocalError("A nova senha deve ter pelo menos 8 caracteres.");
            return;
          }
          if (password !== confirmation) {
            setLocalError("As senhas informadas não são iguais.");
            return;
          }
          setLocalError("");
          onSubmit(password);
        }}
      >
        <div className="security-chip"><KeyRound size={16} /> Recuperação segura</div>
        <h2>Criar nova senha</h2>
        <p className="hint">Defina uma nova senha para voltar a acessar o CoreFlow PDV.</p>
        <label>
          Nova senha
          <input type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="new-password" minLength={8} required />
        </label>
        <label>
          Confirmar nova senha
          <input type="password" value={confirmation} onChange={(event) => setConfirmation(event.target.value)} autoComplete="new-password" minLength={8} required />
        </label>
        <button className="primary-button" type="submit">Atualizar senha</button>
        <button className="text-button" type="button" onClick={onCancel}>Cancelar e voltar</button>
        {(localError || toast) && <p className="form-error">{localError || toast}</p>}
      </form>
    </main>
  );
}

function ConfigurationErrorScreen() {
  return (
    <main className="login-page single-card-login">
      <section className="login-card configuration-error" role="alert">
        <div className="security-chip"><AlertTriangle size={16} /> Configuração necessária</div>
        <h2>CoreFlow indisponível</h2>
        <p className="hint">A autenticação empresarial não foi configurada neste ambiente. Contate o administrador da Strategic Core Systems.</p>
      </section>
    </main>
  );
}

function DomainAccessScreen({
  domainContext,
  onLogout,
  toast
}: {
  domainContext: DomainResolution;
  onLogout: () => void;
  toast: string;
}) {
  return (
    <main className="login-page">
      <section className="login-brand">
        <div className="orbital-mark">
          <img src="/strategic-core-mark-tight.png" alt="Strategic Core Systems" />
        </div>
        <div>
          <span className="eyebrow">Domínio {domainContext.dominio}</span>
          <h1>{domainContext.nomeFantasia}</h1>
          <p>Esta conta não está vinculada à empresa deste domínio.</p>
        </div>
      </section>
      <section className="login-card">
        <div className="security-chip">
          <LockKeyhole size={16} />
          Acesso bloqueado por empresa
        </div>
        <h2>Usuário fora deste domínio</h2>
        <p className="hint">Entre com um usuário criado pelo admin desta empresa ou peça ao dono/admin para cadastrar seu acesso.</p>
        {toast && <p className="form-error">{toast}</p>}
        <button className="primary-button" type="button" onClick={onLogout}>
          Trocar usuário
        </button>
      </section>
    </main>
  );
}

function CreateCompanyScreen({
  onCreateCompany,
  toast
}: {
  onCreateCompany: (input: { razaoSocial: string; nomeFantasia: string; cnpj: string }) => void;
  toast: string;
}) {
  const [razaoSocial, setRazaoSocial] = useState("");
  const [nomeFantasia, setNomeFantasia] = useState("");
  const [cnpj, setCnpj] = useState("");

  return (
    <main className="login-page">
      <section className="login-brand">
        <div className="orbital-mark">
          <img src="/strategic-core-mark-tight.png" alt="Strategic Core Systems" />
        </div>
        <div>
          <span className="eyebrow">No Núcleo das Decisões Inteligentes.</span>
          <h1>CoreFlow PDV</h1>
          <p>Crie a empresa inicial para ativar o isolamento multiempresa.</p>
        </div>
      </section>

      <form
        className="login-card"
        onSubmit={(event) => {
          event.preventDefault();
          onCreateCompany({ razaoSocial, nomeFantasia, cnpj });
        }}
      >
        <div className="security-chip">
          <ShieldCheck size={16} />
          RLS por empresa
        </div>
        <h2>Empresa do revendedor</h2>
        <label>
          Razão social
          <input value={razaoSocial} onChange={(event) => setRazaoSocial(event.target.value)} required />
        </label>
        <label>
          Nome fantasia
          <input value={nomeFantasia} onChange={(event) => setNomeFantasia(event.target.value)} required />
        </label>
        <label>
          CNPJ
          <input value={cnpj} onChange={(event) => setCnpj(event.target.value)} required />
        </label>
        <button className="primary-button" type="submit">
          Ativar empresa
        </button>
        {toast && <p className="form-error">{toast}</p>}
      </form>
    </main>
  );
}

function Sidebar({
  activeModule,
  collapsed,
  mobileOpen,
  isSuperAdmin,
  profile,
  onCloseMobile,
  onCollapse,
  onNavigate
}: {
  activeModule: ModuleId;
  collapsed: boolean;
  mobileOpen: boolean;
  isSuperAdmin: boolean;
  profile?: string;
  onCloseMobile: () => void;
  onCollapse: () => void;
  onNavigate: (moduleId: ModuleId) => void;
}) {
  const items = (isSuperAdmin ? [superAdminNavItem, ...navItems] : navItems).filter((item) =>
    canAccessModule(profile, item.id, isSuperAdmin)
  );

  return (
    <>
      <aside className={`sidebar ${collapsed ? "collapsed" : ""} ${mobileOpen ? "mobile-open" : ""}`}>
        <div className="sidebar-brand">
          <img src="/strategic-core-mark-tight.png" alt="Strategic Core Systems" />
          {!collapsed && (
            <div>
              <strong>CoreFlow PDV</strong>
              <span>Strategic Core Systems</span>
            </div>
          )}
          <button className="icon-button mobile-only" onClick={onCloseMobile} aria-label="Fechar menu">
            <X size={18} />
          </button>
        </div>

        <nav>
          {items.map((item) => (
            <button
              key={item.id}
              className={activeModule === item.id ? "active" : ""}
              onClick={() => onNavigate(item.id)}
              title={collapsed ? item.label : undefined}
            >
              <item.icon size={19} />
              {!collapsed && <span>{item.label}</span>}
            </button>
          ))}
        </nav>

        <button className="collapse-button" onClick={onCollapse}>
          {collapsed ? <ChevronRight size={18} /> : <ChevronLeft size={18} />}
          {!collapsed && <span>Recolher menu</span>}
        </button>
      </aside>
      {mobileOpen && <button className="mobile-backdrop" onClick={onCloseMobile} aria-label="Fechar menu" />}
    </>
  );
}

function SaleReceiptModal({
  sale,
  company,
  autoPrint,
  paperWidth,
  printerName,
  onClose
}: {
  sale: SaleRecord;
  company: CompanyContext | null;
  autoPrint: boolean;
  paperWidth: 58 | 80;
  printerName: string;
  onClose: () => void;
}) {
  const [printError, setPrintError] = useState("");

  function handlePrint() {
    setPrintError("");
    void printReceipt(printerName).catch((error) => {
      setPrintError(error instanceof Error ? error.message : "Falha ao imprimir o comprovante.");
    });
  }

  useEffect(() => {
    if (!autoPrint) return;
    const timer = window.setTimeout(handlePrint, 150);
    return () => window.clearTimeout(timer);
  }, [autoPrint, printerName]);

  const fiscalLabel =
    sale.statusFiscal === "AUTORIZADA"
      ? "NFC-e autorizada"
      : sale.statusFiscal === "ENVIANDO"
        ? "NFC-e em processamento"
        : "Comprovante nao fiscal";

  return createPortal(
    <div className={`modal-backdrop receipt-modal-backdrop receipt-paper-${paperWidth}`} role="presentation" onMouseDown={onClose}>
      <section className="modal-card receipt-modal" role="dialog" aria-modal="true" aria-label="Comprovante de venda" onMouseDown={(event) => event.stopPropagation()}>
        <div className="modal-header no-print">
          <div>
            <span className="eyebrow">Cupom de venda</span>
            <h2>Comprovante para impressao</h2>
          </div>
          <button className="icon-button" aria-label="Fechar" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <div className="receipt-print-area">
          <div className="receipt-header">
            <strong>{company?.nomeFantasia || "CoreFlow PDV"}</strong>
            <span>{company?.razaoSocial || "Strategic Core Systems"}</span>
            {company?.cnpj && <span>CNPJ {company.cnpj}</span>}
            {company?.endereco && <span>{company.endereco}</span>}
          </div>

          <div className="receipt-divider" />
          <strong className="receipt-document-title">Comprovante de venda</strong>
          <div className="receipt-meta">
            <span>Venda: <strong>{sale.numero}</strong></span>
            <span>Data: {sale.data}</span>
            <span>Cliente: {sale.clienteCpf ? `CPF ${sale.clienteCpf}` : "Consumidor nao identificado"}</span>
            <span>Status: {fiscalLabel}</span>
          </div>
          <div className="receipt-divider" />

          <div className="receipt-list-head"><span>Item / descricao</span><span>Valor</span></div>
          <div className="receipt-items">
            {sale.itens.map((item, index) => (
              <div className="receipt-item" key={item.id}>
                <div className="receipt-item-name">
                  <span>{String(index + 1).padStart(3, "0")} {item.codigo}</span>
                  <strong>{item.descricao}</strong>
                </div>
                <div className="receipt-item-values">
                  <span>{item.quantidade} {item.unidadeComercialFiscal || "UN"} x {formatMoney(item.valorUnitario)}</span>
                  <b>{formatMoney(item.total)}</b>
                </div>
                {item.desconto > 0 && <div className="receipt-item-discount"><span>Desconto no item</span><span>- {formatMoney(item.desconto)}</span></div>}
              </div>
            ))}
          </div>

          <div className="receipt-divider" />
          <div className="receipt-totals">
            <span>Subtotal dos produtos <strong>{formatMoney(sale.subtotal)}</strong></span>
            <span>Total de descontos <strong>{formatMoney(sale.descontoTotal)}</strong></span>
            <span className="receipt-grand-total">Valor total <strong>{formatMoney(sale.total)}</strong></span>
          </div>
          <div className="receipt-divider" />
          <div className="receipt-payment"><span>Pagamento: {sale.formaPagamento}</span><strong>{formatMoney(sale.total)}</strong></div>
          <div className="receipt-divider" />
          <p className="receipt-warning">
            {sale.statusFiscal === "AUTORIZADA"
              ? "NFC-e vinculada autorizada. Este comprovante nao substitui o DANFE-NFC-e."
              : "Comprovante nao fiscal. Nao substitui a NFC-e autorizada pela SEFAZ."}
          </p>
          <p className="receipt-footer">CoreFlow PDV</p>
        </div>

        {printError && <p className="receipt-print-error no-print" role="alert">{printError}</p>}
        <div className="modal-actions no-print">
          <button className="secondary-button" type="button" onClick={onClose}>Fechar</button>
          <button className="primary-button" type="button" onClick={handlePrint}>
            <Printer size={16} />
            Imprimir
          </button>
        </div>
      </section>
    </div>,
    document.body
  );
}

function Dashboard({
  products,
  documents,
  customers,
  company,
  users,
  fiscalSettings
}: {
  products: Product[];
  documents: FiscalDocument[];
  customers: Customer[];
  company: CompanyContext | null;
  users: CompanyUserLink[];
  fiscalSettings: FiscalSettings | null;
}) {
  const lowStock = products.filter((product) => product.estoqueAtual <= product.estoqueMinimo).length;
  const authorized = documents.filter((document) => document.status === "AUTORIZADA").length;
  const rejected = documents.filter((document) => document.status === "REJEITADA").length;
  const revenue = documents.reduce((sum, document) => sum + document.total, 0);
  const averageTicket = revenue / Math.max(documents.length, 1);
  const onboarding = buildCompanyOnboarding({ products, customers, company, users, fiscalSettings });

  return (
    <section className="module-grid">
      <OnboardingAssistant progress={onboarding} />

      <div className="kpi-grid">
        <Kpi title="Vendas do dia" value="38" icon={ShoppingCart} trend="+12%" />
        <Kpi title="Faturamento do dia" value={formatMoney(revenue)} icon={WalletCards} trend="+8,4%" />
        <Kpi title="Cupons autorizados" value={String(authorized)} icon={BadgeCheck} tone="success" />
        <Kpi title="Cupons rejeitados" value={String(rejected)} icon={AlertTriangle} tone={rejected ? "danger" : "neutral"} />
        <Kpi title="Estoque baixo" value={String(lowStock)} icon={Boxes} tone={lowStock ? "warning" : "neutral"} />
        <Kpi title="Total de clientes" value="1.284" icon={Users} />
        <Kpi title="Ticket médio" value={formatMoney(averageTicket)} icon={CreditCard} />
        <Kpi title="Pagamento líder" value="Pix 42%" icon={DatabaseZap} />
      </div>

      <div className="chart-grid">
        <Panel title="Vendas por período" icon={BarChart3}>
          <BarSeries values={[48, 64, 52, 76, 92, 88, 106]} />
        </Panel>
        <Panel title="Status fiscal das NFC-e" icon={FileBadge}>
          <StatusStack documents={documents} />
        </Panel>
        <Panel title="Produtos mais vendidos" icon={Layers3}>
          <RankList
            rows={[
              ["Café Premium Torrado 500g", "128 un"],
              ["Detergente Neutro 500ml", "94 un"],
              ["Açúcar Cristal 1kg", "86 un"],
              ["Fone Bluetooth Compact", "23 un"]
            ]}
          />
        </Panel>
        <Panel title="Formas de pagamento" icon={WalletCards}>
          <PaymentBars />
        </Panel>
      </div>
    </section>
  );
}

function buildCompanyOnboarding({
  products,
  customers,
  company,
  users,
  fiscalSettings
}: {
  products: Product[];
  customers: Customer[];
  company: CompanyContext | null;
  users: CompanyUserLink[];
  fiscalSettings: FiscalSettings | null;
}) {
  const hasProducts = products.length > 0;
  const hasStock = products.some((product) => product.estoqueAtual > 0);
  const fiscalReady = Boolean(fiscalSettings?.certificadoConfigurado && fiscalSettings?.cscConfigurado);
  const licenseOk = Boolean(company?.license?.operacional);

  const items = [
    { label: "Empresa criada", done: Boolean(company), detail: company?.nomeFantasia ?? "Cadastro inicial pendente" },
    { label: "Licença operacional", done: licenseOk, detail: company?.license ? `${company.license.planoNome} | ${company.license.status}` : "Sem licença" },
    { label: "Usuário admin", done: users.some((user) => user.perfil === "admin" && user.ativo), detail: `${users.length} usuário(s) ativo(s)` },
    { label: "Produtos cadastrados", done: hasProducts, detail: `${products.length} produto(s)` },
    { label: "Estoque configurado", done: hasStock, detail: hasStock ? "Há produtos com saldo" : "Informe saldo inicial" },
    { label: "Clientes opcionais", done: customers.length > 0, detail: `${customers.length} cliente(s)` },
    { label: "Fiscal preparado", done: fiscalReady, detail: fiscalReady ? "Certificado e CSC configurados" : "Pode ficar para a etapa final" }
  ];

  const done = items.filter((item) => item.done).length;
  let status = "Cadastro iniciado";
  if (!licenseOk) status = "Bloqueado por licença";
  else if (hasProducts && hasStock) status = fiscalReady ? "Pronto para vender e emitir" : "Pronto para vender | fiscal pendente";
  else if (done >= 3) status = "Configuração em andamento";

  return {
    done,
    total: items.length,
    percent: Math.round((done / items.length) * 100),
    status,
    items
  };
}

function OnboardingAssistant({
  progress
}: {
  progress: ReturnType<typeof buildCompanyOnboarding>;
}) {
  return (
    <Panel title="Assistente de implantação" icon={ClipboardList}>
      <div className="onboarding-assistant">
        <div className="onboarding-score">
          <strong>{progress.percent}%</strong>
          <span>{progress.status}</span>
        </div>
        <div className="progress-track" aria-label={`Implantação ${progress.percent}%`}>
          <span style={{ width: `${progress.percent}%` }} />
        </div>
        <div className="checklist-grid">
          {progress.items.map((item) => (
            <article className={item.done ? "checklist-item done" : "checklist-item"} key={item.label}>
              <span className={`badge ${item.done ? "success" : "warning"}`}>{item.done ? "OK" : "Pendente"}</span>
              <div>
                <strong>{item.label}</strong>
                <small>{item.detail}</small>
              </div>
            </article>
          ))}
        </div>
      </div>
    </Panel>
  );
}

function SuperAdminModule({ profile }: { profile: SuperAdminProfile }) {
  const [companies, setCompanies] = useState<SuperAdminCompanySummary[]>([]);
  const [users, setUsers] = useState<SuperAdminUserLink[]>([]);
  const [accountsPage, setAccountsPage] = useState<CoreAdminAccountsPage>({ accounts: [], page: 1, total: 0, pageSize: 50 });
  const [managedCompanyId, setManagedCompanyId] = useState("");
  const [companyAccountsPage, setCompanyAccountsPage] = useState<CoreAdminAccountsPage>({ accounts: [], page: 1, total: 0, pageSize: 50 });
  const [companyAccountsLoading, setCompanyAccountsLoading] = useState(false);
  const [domains, setDomains] = useState<any[]>([]);
  const [plans, setPlans] = useState<SaaSPlan[]>([]);
  const [licenses, setLicenses] = useState<CompanyLicense[]>([]);
  const [invoices, setInvoices] = useState<BillingInvoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [retailerModalOpen, setRetailerModalOpen] = useState(false);
  const [companyEditor, setCompanyEditor] = useState<CoreAdminCompanyDetails | null>(null);
  const [companyEditorLoading, setCompanyEditorLoading] = useState(false);
  const [permissionsEditor, setPermissionsEditor] = useState<{
    linkId: string; email: string; profile: string; denied: string[];
  } | null>(null);
  const [permissionsError, setPermissionsError] = useState("");
  const [permissionsSaving, setPermissionsSaving] = useState(false);
  const canViewAccounts = profile.role === "owner" || profile.role === "admin";

  async function refresh() {
    setLoading(true);
    setError("");
    try {
      const [data, accountData, companyAccountData] = await Promise.all([
        loadSuperAdminDashboard(),
        canViewAccounts ? loadCoreAdminAccounts(accountsPage.page) : Promise.resolve(accountsPage),
        canViewAccounts && managedCompanyId
          ? loadCoreAdminAccounts(companyAccountsPage.page, managedCompanyId)
          : Promise.resolve(null)
      ]);
      setCompanies(data.companies);
      setUsers(data.users);
      setAccountsPage(accountData);
      if (companyAccountData) setCompanyAccountsPage(companyAccountData);
      setDomains(data.domains);
      setPlans(data.plans);
      setLicenses(data.licenses);
      setInvoices(data.invoices);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Falha ao carregar Core Admin.");
    } finally {
      setLoading(false);
    }
  }

  async function changeAccountsPage(page: number) {
    setError("");
    try {
      setAccountsPage(await loadCoreAdminAccounts(page));
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Falha ao carregar contas.");
    }
  }

  async function openManagedCompany(empresaId: string) {
    setManagedCompanyId(empresaId);
    setCompanyAccountsPage({ accounts: [], page: 1, total: 0, pageSize: 50 });
    if (!empresaId) return;
    setCompanyAccountsLoading(true);
    setError("");
    try {
      setCompanyAccountsPage(await loadCoreAdminAccounts(1, empresaId));
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Falha ao abrir a empresa.");
    } finally {
      setCompanyAccountsLoading(false);
    }
  }

  async function openCompanyEditor() {
    if (!managedCompanyId) return;
    setCompanyEditorLoading(true);
    setError("");
    try {
      setCompanyEditor(await loadCompanyForCoreAdmin(managedCompanyId));
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Falha ao carregar dados da empresa.");
    } finally {
      setCompanyEditorLoading(false);
    }
  }

  async function changeCompanyAccountsPage(page: number) {
    if (!managedCompanyId) return;
    setCompanyAccountsLoading(true);
    setError("");
    try {
      setCompanyAccountsPage(await loadCoreAdminAccounts(page, managedCompanyId));
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Falha ao carregar usuários da empresa.");
    } finally {
      setCompanyAccountsLoading(false);
    }
  }

  useEffect(() => {
    refresh();
  }, []);

  const totalRevenue = companies.reduce((sum, company) => sum + company.faturamentoTotal, 0);
  const activeCompanies = companies.filter((company) => company.ativo).length;
  const activeDomains = domains.filter((domain: any) => domain.status === "ativo").length;
  const pendingDomains = domains.filter((domain: any) => domain.status !== "ativo").length;
  const companiesWithoutDomain = companies.filter(
    (company) => !domains.some((domain: any) => domain.empresa_id === company.id)
  ).length;
  const adminUsers = users.filter((user) => user.perfil === "admin" && user.ativo).length;
  const managedCompany = companies.find((company) => company.id === managedCompanyId);
  const blockedLicenses = licenses.filter((license) => license.status === "bloqueado" || license.status === "vencido").length;
  const trialLicenses = licenses.filter((license) => license.status === "teste").length;
  const recurringRevenue = licenses
    .filter((license) => license.status === "ativo" || license.status === "teste")
    .reduce((sum, license) => sum + license.precoMensal, 0);
  const openInvoices = invoices.filter((invoice) => invoice.status === "aberta" || invoice.status === "vencida");
  const overdueInvoices = invoices.filter((invoice) => invoice.status === "vencida");
  const receivableTotal = openInvoices.reduce((sum, invoice) => sum + invoice.valor, 0);

  return (
    <section className="module-grid">
      <div className="admin-hero">
        <div>
          <span className="eyebrow">Core Admin</span>
          <h2>{profile.nome}</h2>
          <p>{profile.cargo} | {profile.role}</p>
        </div>
        <ShieldCheck size={42} />
      </div>

      {error && <div className="toast static">{error}</div>}
      {success && <div className="toast static">{success}</div>}
      {loading && <Panel title="Carregando administração" icon={RefreshCcw}>Sincronizando dados globais.</Panel>}

      {!loading && (
        <>
          <Panel
            title="Revendedores e empresas"
            icon={Building2}
            action={
              <button className="primary-button compact" type="button" onClick={() => setRetailerModalOpen(true)}>
                Criar revendedor / empresa
              </button>
            }
          >
            <p className="hint">Crie a empresa, o domínio de acesso e a conta dona/admin no mesmo fluxo. Os funcionários serão cadastrados pelo admin da empresa.</p>
          </Panel>

          {retailerModalOpen && (
            <div className="modal-backdrop" role="presentation" onMouseDown={() => setRetailerModalOpen(false)}>
              <section className="modal-card core-admin-modal" role="dialog" aria-modal="true" aria-label="Criar revendedor / empresa" onMouseDown={(event) => event.stopPropagation()}>
                <div className="modal-header">
                  <div>
                    <span className="eyebrow">Core Admin</span>
                    <h2>Criar revendedor / empresa</h2>
                  </div>
                  <button className="icon-button" aria-label="Fechar" onClick={() => setRetailerModalOpen(false)}>
                    <X size={18} />
                  </button>
                </div>
                <CoreAdminRetailerForm
                  onSubmit={async (payload) => {
                    const result: any = await createRetailerFromCoreAdmin(payload);
                    setSuccess(`Revendedor/empresa criado com dono admin e domínio. Senha temporária: ${result?.temporary_password ?? "definida manualmente"}`);
                    setRetailerModalOpen(false);
                    await refresh();
                  }}
                  onError={setError}
                />
              </section>
            </div>
          )}

          <div className="kpi-grid">
            <Kpi title="Empresas ativas" value={String(activeCompanies)} icon={Building2} tone="success" />
            <Kpi title="Usuários vinculados" value={String(users.length)} icon={Users} />
            {canViewAccounts && <Kpi title="Contas cadastradas" value={String(accountsPage.total)} icon={Users} />}
            <Kpi title="Domínios ativos" value={`${activeDomains}/${domains.length}`} icon={DatabaseZap} tone={pendingDomains ? "warning" : "success"} />
            <Kpi title="Admins ativos" value={String(adminUsers)} icon={ShieldCheck} />
            <Kpi title="Sem domínio" value={String(companiesWithoutDomain)} icon={Store} tone={companiesWithoutDomain ? "warning" : "success"} />
            <Kpi title="Licenças em teste" value={String(trialLicenses)} icon={BadgeCheck} tone="info" />
            <Kpi title="Licenças bloqueadas" value={String(blockedLicenses)} icon={LockKeyhole} tone={blockedLicenses ? "danger" : "success"} />
            <Kpi title="MRR estimado" value={formatMoney(recurringRevenue)} icon={CreditCard} />
            <Kpi title="A receber" value={formatMoney(receivableTotal)} icon={WalletCards} tone={receivableTotal ? "warning" : "success"} />
            <Kpi title="Cobranças vencidas" value={String(overdueInvoices.length)} icon={AlertTriangle} tone={overdueInvoices.length ? "danger" : "success"} />
            <Kpi title="Faturamento monitorado" value={formatMoney(totalRevenue)} icon={WalletCards} />
          </div>

          <div className="chart-grid">
            <Panel title="Esteira de implantação" icon={ClipboardList}>
              <div className="onboarding-list">
                {companies.slice(0, 6).map((company) => {
                  const companyDomains = domains.filter((domain: any) => domain.empresa_id === company.id);
                  const hasAdmin = users.some((user) => user.empresaId === company.id && user.perfil === "admin" && user.ativo);
                  const hasActiveDomain = companyDomains.some((domain: any) => domain.status === "ativo");
                  const license = licenses.find((item) => item.empresaId === company.id);
                  const hasProducts = company.totalProdutos > 0;
                  const readyToSell = Boolean(license && ["ativo", "teste"].includes(license.status) && hasProducts && hasAdmin);
                  const doneSteps = [hasAdmin, Boolean(license), hasProducts, hasActiveDomain].filter(Boolean).length;
                  const percent = Math.round((doneSteps / 4) * 100);
                  return (
                    <article className="onboarding-row" key={company.id}>
                      <div>
                        <strong>{company.nomeFantasia}</strong>
                        <span>{company.cnpj} | {percent}% | {readyToSell ? "Pronto para vender" : "Em implantação"}</span>
                      </div>
                      <span className={`badge ${hasAdmin ? "success" : "warning"}`}>Admin</span>
                      <span className={`badge ${license ? "success" : "danger"}`}>Licença</span>
                      <span className={`badge ${hasProducts ? "success" : "warning"}`}>Produtos</span>
                      <span className={`badge ${companyDomains.length ? "info" : "neutral"}`}>Domínio</span>
                      <span className={`badge ${hasActiveDomain ? "success" : "warning"}`}>{hasActiveDomain ? "Ativo" : "Pendente"}</span>
                    </article>
                  );
                })}
                {!companies.length && <p className="empty-state">Nenhum revendedor cadastrado ainda.</p>}
              </div>
            </Panel>

            <Panel title="Matriz de permissões por cargo" icon={ShieldCheck}>
              <RolePermissionMatrix />
            </Panel>

            <LicenseManagementPanel
              licenses={licenses}
              plans={plans}
              onSave={async (input) => {
                await updateCompanyLicense(input);
                setSuccess("Licença atualizada.");
                await refresh();
              }}
              onError={setError}
            />

            <BillingPanel
              invoices={invoices}
              onRegisterPayment={async (input) => {
                await registerBillingPayment(input);
                setSuccess("Pagamento registrado e licença renovada.");
                await refresh();
              }}
              onError={setError}
            />

            <Panel title="Empresas e revendedores" icon={Building2}>
              <ResponsiveTable
                headers={["Empresa", "CNPJ", "UF", "Usuários", "Vendas", "NFC-e"]}
                rows={companies.map((company) => [
                  company.nomeFantasia,
                  company.cnpj,
                  `${company.uf}/${company.municipio}`,
                  String(company.totalUsuarios),
                  `${company.totalVendas} | ${formatMoney(company.faturamentoTotal)}`,
                  `${company.nfceAutorizadas} aut. / ${company.nfceRejeitadas} rej.`
                ])}
              />
              {canViewAccounts && <label className="core-admin-company-picker">
                Gerenciar empresa
                <select value={managedCompanyId} onChange={(event) => openManagedCompany(event.target.value)}>
                  <option value="">Selecione uma empresa</option>
                  {companies.map((company) => <option key={company.id} value={company.id}>{company.nomeFantasia}</option>)}
                </select>
              </label>}
            </Panel>

            {canViewAccounts && <Panel title="Todas as contas" icon={Users} className="admin-wide-panel">
              <ResponsiveTable
                headers={["Nome", "E-mail", "Acesso Core", "Empresa e cargo"]}
                rows={accountsPage.accounts.map((account) => [
                  account.name || "-",
                  account.email || "Sem e-mail",
                  account.superAdminRole ? `${account.superAdminCargo || "Core Admin"} (${account.superAdminRole})` : "-",
                  account.companies.length
                    ? account.companies.map((link) => `${link.empresaNome}: ${link.perfil}${link.ativo ? "" : " (inativo)"}`).join("; ")
                    : "Sem vínculo de empresa"
                ])}
              />
              {!accountsPage.accounts.length && <p className="empty-state">Nenhuma conta nesta página.</p>}
              <div className="core-admin-pagination">
                <span>{accountsPage.total} conta(s) · Página {accountsPage.page} de {Math.max(1, Math.ceil(accountsPage.total / accountsPage.pageSize))}</span>
                <div>
                  <button className="icon-button" type="button" title="Página anterior" aria-label="Página anterior" disabled={accountsPage.page <= 1} onClick={() => changeAccountsPage(accountsPage.page - 1)}><ChevronLeft size={18} /></button>
                  <button className="icon-button" type="button" title="Próxima página" aria-label="Próxima página" disabled={accountsPage.page * accountsPage.pageSize >= accountsPage.total} onClick={() => changeAccountsPage(accountsPage.page + 1)}><ChevronRight size={18} /></button>
                </div>
              </div>
            </Panel>}

            {canViewAccounts && <div className="core-admin-accountants-wrap"><CoreAdminAccountants companies={companies} /></div>}

            {canViewAccounts && managedCompany && <Panel title={`Gerenciar ${managedCompany.nomeFantasia}`} icon={UserCog} className="admin-wide-panel">
              <div className="core-admin-company-summary">
                <StatusLine label="CNPJ" status={managedCompany.cnpj} tone="info" />
                <StatusLine label="Situação" status={managedCompany.ativo ? "Ativa" : "Inativa"} tone={managedCompany.ativo ? "success" : "warning"} />
                <StatusLine label="Usuários vinculados" status={String(companyAccountsPage.total)} tone="info" />
              </div>
              <button className="secondary-button compact" type="button" disabled={companyEditorLoading} onClick={openCompanyEditor}>
                {companyEditorLoading ? "Carregando..." : "Editar empresa"}
              </button>
              {companyAccountsLoading && <p className="hint">Carregando usuários da empresa...</p>}
              <div className="access-list">
                {companyAccountsPage.accounts.map((account) => {
                  const link = account.companies[0];
                  if (!link) return null;
                  return <div className="access-row" key={link.linkId}>
                    <div>
                      <strong>{account.name || account.email || account.id.slice(0, 8)}</strong>
                      <span>{account.email || "Sem e-mail"}</span>
                      <span>{account.emailConfirmed ? "E-mail confirmado" : "E-mail não confirmado"} · Último login: {account.lastSignInAt ? new Date(account.lastSignInAt).toLocaleString("pt-BR") : "nunca"}</span>
                    </div>
                    <select
                      aria-label={`Cargo de ${account.email || account.id}`}
                      value={link.perfil}
                      onChange={async (event) => {
                        try {
                          await updateAccessFromCoreAdmin({ usuarios_empresas_id: link.linkId, perfil: event.target.value });
                          setSuccess("Cargo atualizado. Restrições individuais reiniciadas.");
                          await refresh();
                        } catch (updateError) {
                          setError(updateError instanceof Error ? updateError.message : "Falha ao atualizar cargo.");
                        }
                      }}
                    >
                      <option value="admin">Admin</option>
                      <option value="gerente">Gerente</option>
                      <option value="operador">Operador de caixa</option>
                      <option value="estoquista">Estoquista</option>
                      <option value="visualizador">Visualizador</option>
                    </select>
                    <button
                      className="secondary-button compact"
                      type="button"
                      onClick={() => {
                        setPermissionsError("");
                        setPermissionsEditor({
                          linkId: link.linkId,
                          email: account.email || account.name || "Usuário",
                          profile: link.perfil,
                          denied: [...link.permissoesNegadas]
                        });
                      }}
                    >
                      Permissões
                    </button>
                    <button
                      className={link.ativo ? "secondary-button compact" : "primary-button compact"}
                      onClick={async () => {
                        try {
                          await updateAccessFromCoreAdmin({ usuarios_empresas_id: link.linkId, ativo: !link.ativo });
                          setSuccess(link.ativo ? "Acesso desativado." : "Acesso ativado.");
                          await refresh();
                        } catch (updateError) {
                          setError(updateError instanceof Error ? updateError.message : "Falha ao atualizar acesso.");
                        }
                      }}
                    >
                      {link.ativo ? "Desativar" : "Ativar"}
                    </button>
                  </div>;
                })}
              </div>
              {!companyAccountsLoading && !companyAccountsPage.accounts.length && <p className="empty-state">Nenhum usuário vinculado a esta empresa.</p>}
              <div className="core-admin-pagination">
                <span>Página {companyAccountsPage.page} de {Math.max(1, Math.ceil(companyAccountsPage.total / companyAccountsPage.pageSize))}</span>
                <div>
                  <button className="icon-button" type="button" title="Página anterior" aria-label="Página anterior dos usuários" disabled={companyAccountsPage.page <= 1 || companyAccountsLoading} onClick={() => changeCompanyAccountsPage(companyAccountsPage.page - 1)}><ChevronLeft size={18} /></button>
                  <button className="icon-button" type="button" title="Próxima página" aria-label="Próxima página dos usuários" disabled={companyAccountsPage.page * companyAccountsPage.pageSize >= companyAccountsPage.total || companyAccountsLoading} onClick={() => changeCompanyAccountsPage(companyAccountsPage.page + 1)}><ChevronRight size={18} /></button>
                </div>
              </div>
            </Panel>}

            {companyEditor && <div className="modal-backdrop" role="presentation" onMouseDown={() => setCompanyEditor(null)}>
              <section className="modal-card core-admin-modal" role="dialog" aria-modal="true" aria-label="Editar empresa" onMouseDown={(event) => event.stopPropagation()}>
                <div className="modal-header">
                  <div><span className="eyebrow">Core Admin</span><h2>Editar empresa</h2></div>
                  <button className="icon-button" type="button" aria-label="Fechar" onClick={() => setCompanyEditor(null)}><X size={18} /></button>
                </div>
                <CoreAdminCompanyEditForm
                  company={companyEditor}
                  onSubmit={async (input) => {
                    await updateCompanyFromCoreAdmin(input);
                    setCompanyEditor(null);
                    setSuccess("Dados da empresa atualizados.");
                    await refresh();
                  }}
                  onError={setError}
                />
              </section>
            </div>}

            {permissionsEditor && <div className="modal-backdrop" role="presentation" onMouseDown={() => setPermissionsEditor(null)}>
              <section className="modal-card core-admin-modal" role="dialog" aria-modal="true" aria-label="Permissões individuais" onMouseDown={(event) => event.stopPropagation()}>
                <div className="modal-header">
                  <div>
                    <span className="eyebrow">Core Admin</span>
                    <h2>Permissões individuais</h2>
                    <p>{permissionsEditor.email} · {roleLabels[permissionsEditor.profile] ?? permissionsEditor.profile}</p>
                  </div>
                  <button className="icon-button" type="button" aria-label="Fechar" onClick={() => setPermissionsEditor(null)}><X size={18} /></button>
                </div>
                <div className="individual-permissions">
                  {editableAreas.map((area) => {
                    const fromRole = roleCanEdit(permissionsEditor.profile, area.id);
                    return <label key={area.id} className="individual-permission">
                      <input
                        type="checkbox"
                        checked={fromRole && !permissionsEditor.denied.includes(area.id)}
                        disabled={!fromRole}
                        onChange={(event) => setPermissionsEditor((current) => current ? {
                          ...current,
                          denied: event.target.checked
                            ? current.denied.filter((item) => item !== area.id)
                            : [...current.denied, area.id]
                        } : null)}
                      />
                      <span>{area.label}</span>
                    </label>;
                  })}
                </div>
                {permissionsError && <p className="form-error" role="alert">{permissionsError}</p>}
                <div className="entry-actions">
                  <button className="secondary-button" type="button" disabled={permissionsSaving} onClick={() => setPermissionsEditor(null)}>Cancelar</button>
                  <button className="primary-button" type="button" disabled={permissionsSaving} onClick={async () => {
                    setPermissionsSaving(true);
                    setPermissionsError("");
                    try {
                      await updateAccessFromCoreAdmin({
                        usuarios_empresas_id: permissionsEditor.linkId,
                        permissoes_negadas: permissionsEditor.denied
                      });
                      setPermissionsEditor(null);
                      setSuccess("Permissões individuais atualizadas.");
                      await refresh();
                    } catch (updateError) {
                      setPermissionsError(updateError instanceof Error ? updateError.message : "Falha ao atualizar permissões.");
                    } finally {
                      setPermissionsSaving(false);
                    }
                  }}>{permissionsSaving ? "Salvando..." : "Salvar permissões"}</button>
                </div>
              </section>
            </div>}

            <Panel title="Domínios por empresa" icon={Store}>
              <ResponsiveTable
                headers={["Domínio", "Empresa", "Status", "Observação"]}
                rows={domains.map((domain: any) => {
                  const company = Array.isArray(domain.empresas) ? domain.empresas[0] : domain.empresas;
                  return [
                    domain.dominio,
                    company?.nome_fantasia ?? "Empresa",
                    domain.status,
                    domain.observacao ?? "-"
                  ];
                })}
              />
            </Panel>

            <Panel title="Cargos globais Core Admin" icon={ShieldCheck}>
              <div className="status-list">
                <StatusLine label="Owner" status="Acesso total, super admins e permissões" tone="success" />
                <StatusLine label="Admin" status="Empresas, usuários, domínios e suporte" tone="info" />
                <StatusLine label="Support" status="Atendimento e leitura operacional" tone="warning" />
                <StatusLine label="Auditor" status="Somente leitura global" tone="muted" />
              </div>
            </Panel>
          </div>
        </>
      )}
    </section>
  );
}

function BillingPanel({
  invoices,
  onRegisterPayment,
  onError
}: {
  invoices: BillingInvoice[];
  onRegisterPayment: (input: {
    cobrancaId: string;
    pagoEm?: string;
    mesesRenovacao: number;
    formaPagamento?: string;
    referenciaExterna?: string;
    observacao?: string;
  }) => Promise<void>;
  onError: (message: string) => void;
}) {
  const orderedInvoices = [...invoices].sort((a, b) => a.vencimento.localeCompare(b.vencimento));

  return (
    <Panel title="Cobranças e renovações" icon={WalletCards} className="admin-wide-panel">
      <div className="billing-list">
        {orderedInvoices.slice(0, 8).map((invoice) => (
          <BillingRow
            key={invoice.id}
            invoice={invoice}
            onRegisterPayment={onRegisterPayment}
            onError={onError}
          />
        ))}
        {!orderedInvoices.length && <p className="empty-state">Nenhuma cobrança gerada ainda.</p>}
      </div>
    </Panel>
  );
}

function BillingRow({
  invoice,
  onRegisterPayment,
  onError
}: {
  invoice: BillingInvoice;
  onRegisterPayment: (input: {
    cobrancaId: string;
    pagoEm?: string;
    mesesRenovacao: number;
    formaPagamento?: string;
    referenciaExterna?: string;
    observacao?: string;
  }) => Promise<void>;
  onError: (message: string) => void;
}) {
  const [form, setForm] = useState({
    pagoEm: new Date().toISOString().slice(0, 10),
    mesesRenovacao: "1",
    formaPagamento: "manual",
    referenciaExterna: "",
    observacao: ""
  });
  const paid = invoice.status === "paga";

  return (
    <article className="billing-row">
      <div className="billing-heading">
        <div>
          <strong>{invoice.empresaNome}</strong>
          <span>{invoice.competencia} | {invoice.planoNome ?? "Plano"} | venc. {invoice.vencimento}</span>
        </div>
        <span className={`badge ${invoice.status === "paga" ? "success" : invoice.status === "vencida" ? "danger" : "warning"}`}>
          {invoice.status}
        </span>
      </div>

      <div className="billing-main">
        <strong>{formatMoney(invoice.valor)}</strong>
        <input type="date" value={form.pagoEm} disabled={paid} onChange={(event) => setForm({ ...form, pagoEm: event.target.value })} />
        <input type="number" min={1} value={form.mesesRenovacao} disabled={paid} onChange={(event) => setForm({ ...form, mesesRenovacao: event.target.value })} aria-label="Meses de renovação" />
        <select value={form.formaPagamento} disabled={paid} onChange={(event) => setForm({ ...form, formaPagamento: event.target.value })}>
          <option value="manual">Manual</option>
          <option value="pix">Pix</option>
          <option value="cartao">Cartão</option>
          <option value="boleto">Boleto</option>
          <option value="transferencia">Transferência</option>
        </select>
      </div>

      <div className="billing-main notes">
        <input placeholder="Referência externa" value={form.referenciaExterna} disabled={paid} onChange={(event) => setForm({ ...form, referenciaExterna: event.target.value })} />
        <input placeholder="Observação" value={form.observacao} disabled={paid} onChange={(event) => setForm({ ...form, observacao: event.target.value })} />
        <button
          className="primary-button compact"
          disabled={paid}
          onClick={() =>
            onRegisterPayment({
              cobrancaId: invoice.id,
              pagoEm: form.pagoEm,
              mesesRenovacao: Number(form.mesesRenovacao),
              formaPagamento: form.formaPagamento,
              referenciaExterna: form.referenciaExterna,
              observacao: form.observacao
            }).catch((error) => onError(error.message))
          }
        >
          Registrar pagamento
        </button>
      </div>
    </article>
  );
}

function LicenseManagementPanel({
  licenses,
  plans,
  onSave,
  onError
}: {
  licenses: CompanyLicense[];
  plans: SaaSPlan[];
  onSave: (input: {
    id: string;
    planoId: string;
    status: CompanyLicense["status"];
    vencimento?: string;
    limiteUsuarios: number;
    limiteProdutos: number;
    observacao?: string;
    bloqueioMotivo?: string;
  }) => Promise<void>;
  onError: (message: string) => void;
}) {
  return (
    <Panel title="Planos e licenças dos revendedores" icon={CreditCard} className="admin-wide-panel">
      <div className="license-list">
        {licenses.map((license) => (
          <LicenseRow
            key={license.id}
            license={license}
            plans={plans}
            onSave={onSave}
            onError={onError}
          />
        ))}
        {!licenses.length && <p className="empty-state">Nenhuma licença criada ainda.</p>}
      </div>
    </Panel>
  );
}

function LicenseRow({
  license,
  plans,
  onSave,
  onError
}: {
  license: CompanyLicense;
  plans: SaaSPlan[];
  onSave: (input: {
    id: string;
    planoId: string;
    status: CompanyLicense["status"];
    vencimento?: string;
    limiteUsuarios: number;
    limiteProdutos: number;
    observacao?: string;
    bloqueioMotivo?: string;
  }) => Promise<void>;
  onError: (message: string) => void;
}) {
  const [form, setForm] = useState({
    planoId: license.planoId,
    status: license.status,
    vencimento: license.vencimento ?? "",
    limiteUsuarios: String(license.limiteUsuarios),
    limiteProdutos: String(license.limiteProdutos),
    observacao: license.observacao ?? "",
    bloqueioMotivo: license.bloqueioMotivo ?? ""
  });

  useEffect(() => {
    setForm({
      planoId: license.planoId,
      status: license.status,
      vencimento: license.vencimento ?? "",
      limiteUsuarios: String(license.limiteUsuarios),
      limiteProdutos: String(license.limiteProdutos),
      observacao: license.observacao ?? "",
      bloqueioMotivo: license.bloqueioMotivo ?? ""
    });
  }, [license]);

  const limitWarning =
    license.usuariosAtivos > Number(form.limiteUsuarios) ||
    license.produtosAtivos > Number(form.limiteProdutos);

  return (
    <article className="license-row">
      <div className="license-heading">
        <div>
          <strong>{license.empresaNome}</strong>
          <span>{license.cnpj} | {license.planoNome} | {formatMoney(license.precoMensal)}/mês</span>
        </div>
        <span className={`badge ${license.status === "ativo" ? "success" : license.status === "bloqueado" || license.status === "vencido" ? "danger" : "warning"}`}>
          {license.status}
        </span>
      </div>

      <div className="license-controls">
        <select value={form.planoId} onChange={(event) => setForm({ ...form, planoId: event.target.value })}>
          {plans.map((plan) => (
            <option value={plan.id} key={plan.id}>
              {plan.nome} - {formatMoney(plan.precoMensal)}
            </option>
          ))}
        </select>
        <select value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value as CompanyLicense["status"] })}>
          <option value="teste">Teste grátis</option>
          <option value="ativo">Ativo</option>
          <option value="vencido">Vencido</option>
          <option value="bloqueado">Bloqueado</option>
          <option value="cancelado">Cancelado</option>
        </select>
        <input type="date" value={form.vencimento} onChange={(event) => setForm({ ...form, vencimento: event.target.value })} />
        <input type="number" min={1} value={form.limiteUsuarios} onChange={(event) => setForm({ ...form, limiteUsuarios: event.target.value })} aria-label="Limite de usuários" />
        <input type="number" min={1} value={form.limiteProdutos} onChange={(event) => setForm({ ...form, limiteProdutos: event.target.value })} aria-label="Limite de produtos" />
      </div>

      <div className="license-controls notes">
        <input placeholder="Observação interna" value={form.observacao} onChange={(event) => setForm({ ...form, observacao: event.target.value })} />
        <input placeholder="Motivo do bloqueio" value={form.bloqueioMotivo} onChange={(event) => setForm({ ...form, bloqueioMotivo: event.target.value })} />
        <button
          className="primary-button compact"
          onClick={() =>
            onSave({
              id: license.id,
              planoId: form.planoId,
              status: form.status,
              vencimento: form.vencimento,
              limiteUsuarios: Number(form.limiteUsuarios),
              limiteProdutos: Number(form.limiteProdutos),
              observacao: form.observacao,
              bloqueioMotivo: form.bloqueioMotivo
            }).catch((error) => onError(error.message))
          }
        >
          Salvar licença
        </button>
      </div>

      <div className="license-usage">
        <span className={license.usuariosAtivos > Number(form.limiteUsuarios) ? "danger-text" : ""}>
          Usuários {license.usuariosAtivos}/{form.limiteUsuarios}
        </span>
        <span className={license.produtosAtivos > Number(form.limiteProdutos) ? "danger-text" : ""}>
          Produtos {license.produtosAtivos}/{form.limiteProdutos}
        </span>
        <span>Vencimento {form.vencimento || "sem data"}</span>
        {limitWarning && <span className="danger-text">Uso acima do limite contratado</span>}
      </div>
    </article>
  );
}

function RolePermissionMatrix() {
  const modules = navItems.filter((item) => item.id !== "fiscal" && item.id !== "gerais");

  return (
    <div className="permission-matrix">
      <div className="permission-row header">
        <span>Cargo</span>
        <span>Módulos liberados</span>
      </div>
      {roleOrder.map((role) => {
        const allowed = new Set(rolePermissions[role] ?? []);
        return (
          <div className="permission-row" key={role}>
            <strong>{roleLabels[role]}</strong>
            <div>
              {modules.map((module) => (
                <span className={`badge ${allowed.has(module.id) ? "success" : "neutral"}`} key={module.id}>
                  {module.label}
                </span>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function CoreAdminRetailerForm({
  onSubmit,
  onError
}: {
  onSubmit: (payload: any) => Promise<void>;
  onError: (message: string) => void;
}) {
  const [form, setForm] = useState({
    email: "",
    nome_admin: "",
    razao_social: "",
    nome_fantasia: "",
    cnpj: "",
    inscricao_estadual: "",
    regime_tributario: "",
    uf: "",
    municipio: "",
    dominio: "",
    dominio_status: "pendente",
    password: ""
  });
  const [states, setStates] = useState<IbgeState[]>([]);
  const [municipalities, setMunicipalities] = useState<IbgeMunicipality[]>([]);
  const [locationError, setLocationError] = useState("");
  const [loadingLocations, setLoadingLocations] = useState(false);
  const [formError, setFormError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    setLoadingLocations(true);
    fetch("https://servicodados.ibge.gov.br/api/v1/localidades/estados?orderBy=nome", { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error("Falha ao carregar estados.");
        return response.json() as Promise<IbgeState[]>;
      })
      .then((data) => {
        setStates(data);
        setLocationError("");
      })
      .catch((error) => {
        if (error.name !== "AbortError") setLocationError("Não foi possível carregar estados do IBGE agora.");
      })
      .finally(() => setLoadingLocations(false));

    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!form.uf) {
      setMunicipalities([]);
      return;
    }
    const controller = new AbortController();
    setLoadingLocations(true);
    fetch(`https://servicodados.ibge.gov.br/api/v1/localidades/estados/${form.uf}/municipios?orderBy=nome`, { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error("Falha ao carregar municípios.");
        return response.json() as Promise<IbgeMunicipality[]>;
      })
      .then((data) => {
        setMunicipalities(data);
        setLocationError("");
        if (!data.some((city) => city.nome === form.municipio)) {
          setForm((current) => ({ ...current, municipio: "" }));
        }
      })
      .catch((error) => {
        if (error.name !== "AbortError") setLocationError("Não foi possível carregar municípios do IBGE agora.");
      })
      .finally(() => setLoadingLocations(false));

    return () => controller.abort();
  }, [form.uf]);

  return (
    <CoreAdminForm title="Criar revendedor / empresa" icon={Building2} onSubmit={() => {
      setFormError("");
      onSubmit(form).catch((error) => {
        const message = error instanceof Error ? error.message : "Falha ao criar empresa.";
        setFormError(message);
        onError(message);
      });
    }}>
      <input placeholder="E-mail do dono/admin" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required />
      <input placeholder="Nome do dono/admin" value={form.nome_admin} onChange={(e) => setForm({ ...form, nome_admin: e.target.value })} />
      <input placeholder="Razão social" value={form.razao_social} onChange={(e) => setForm({ ...form, razao_social: e.target.value })} required />
      <input placeholder="Nome fantasia" value={form.nome_fantasia} onChange={(e) => setForm({ ...form, nome_fantasia: e.target.value })} required />
      <input placeholder="CNPJ" value={form.cnpj} onChange={(e) => setForm({ ...form, cnpj: e.target.value })} required />
      <label>Inscrição estadual
        <input placeholder="Número da IE ou ISENTO (se confirmado)" value={form.inscricao_estadual} onChange={(e) => setForm({ ...form, inscricao_estadual: e.target.value })} required />
      </label>
      <label>Regime tributário
        <select value={form.regime_tributario} onChange={(e) => setForm({ ...form, regime_tributario: e.target.value })} required>
          <option value="">Selecione o regime confirmado</option>
          <option value="simples_nacional">Simples Nacional</option>
          <option value="mei">MEI</option>
          <option value="lucro_presumido">Lucro Presumido</option>
          <option value="lucro_real">Lucro Real</option>
        </select>
      </label>
      <div className="inline-fields">
        <select aria-label="UF da empresa" value={form.uf} onChange={(e) => setForm({ ...form, uf: e.target.value, municipio: "" })} required>
          <option value="">UF</option>
          {states.length ? (
            states.map((state) => (
              <option key={state.id} value={state.sigla}>
                {state.sigla} - {state.nome}
              </option>
            ))
          ) : null}
        </select>
        <select aria-label="Município da empresa" value={form.municipio} onChange={(e) => setForm({ ...form, municipio: e.target.value })} required>
          <option value="">Município</option>
          {municipalities.length ? (
            municipalities.map((city) => (
              <option key={city.id} value={city.nome}>
                {city.nome}
              </option>
            ))
          ) : null}
        </select>
      </div>
      {loadingLocations && <p className="hint">Carregando estados e municípios do IBGE...</p>}
      {locationError && <p className="form-error">{locationError}</p>}
      <input placeholder="Domínio de acesso, ex: app.empresa.com.br" value={form.dominio} onChange={(e) => setForm({ ...form, dominio: e.target.value.toLowerCase().trim() })} required />
      <select value={form.dominio_status} onChange={(e) => setForm({ ...form, dominio_status: e.target.value })}>
        <option value="pendente">Pendente</option>
        <option value="validando_dns">Validando DNS</option>
        <option value="ativo">Ativo</option>
        <option value="bloqueado">Bloqueado</option>
      </select>
      <input placeholder="Senha inicial opcional" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
      <p className="hint">Esta conta será o dono/admin da empresa. Depois ela cria os usuários dos funcionários dentro do app.</p>
      {formError && <p className="form-error" role="alert">{formError}</p>}
    </CoreAdminForm>
  );
}

function CoreAdminCompanyEditForm({
  company,
  onSubmit,
  onError
}: {
  company: CoreAdminCompanyDetails;
  onSubmit: (input: CoreAdminCompanyDetails) => Promise<void>;
  onError: (message: string) => void;
}) {
  const [form, setForm] = useState(company);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");

  return <form className="core-admin-form" onSubmit={async (event) => {
    event.preventDefault();
    setSaving(true);
    setFormError("");
    try {
      await onSubmit(form);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Falha ao atualizar empresa.";
      setFormError(message);
      onError(message);
    } finally {
      setSaving(false);
    }
  }}>
    <label>Razão social<input value={form.razao_social} onChange={(event) => setForm({ ...form, razao_social: event.target.value })} required /></label>
    <label>Nome fantasia<input value={form.nome_fantasia} onChange={(event) => setForm({ ...form, nome_fantasia: event.target.value })} required /></label>
    <label>CNPJ<input value={form.cnpj} readOnly title="CNPJ não pode ser alterado nesta tela" /></label>
    <label>Inscrição estadual<input value={form.inscricao_estadual ?? ""} onChange={(event) => setForm({ ...form, inscricao_estadual: event.target.value })} placeholder="Número da IE ou ISENTO (se confirmado)" required /></label>
    <label>Regime tributário
      <select value={form.regime_tributario} onChange={(event) => setForm({ ...form, regime_tributario: event.target.value })} required>
        <option value="">Selecione o regime confirmado</option>
        <option value="simples_nacional">Simples Nacional</option>
        <option value="mei">MEI</option>
        <option value="lucro_presumido">Lucro Presumido</option>
        <option value="lucro_real">Lucro Real</option>
      </select>
    </label>
    <div className="inline-fields">
      <label>UF<input value={form.uf} maxLength={2} onChange={(event) => setForm({ ...form, uf: event.target.value.toUpperCase() })} required /></label>
      <label>Município<input value={form.municipio} onChange={(event) => setForm({ ...form, municipio: event.target.value })} required /></label>
    </div>
    {formError && <p className="form-error" role="alert">{formError}</p>}
    <button className="primary-button compact" type="submit" disabled={saving}>{saving ? "Salvando..." : "Salvar alterações"}</button>
  </form>;
}

function CoreAdminForm({
  title,
  icon: Icon,
  onSubmit,
  children
}: {
  title: string;
  icon: LucideIcon;
  onSubmit: () => void;
  children: ReactNode;
}) {
  return (
    <form
      className="core-admin-form"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      <h3>
        <Icon size={17} />
        {title}
      </h3>
      {children}
      <button className="primary-button compact" type="submit">
        Salvar
      </button>
    </form>
  );
}

function PdvModule(props: {
  products: Product[];
  searchTerm: string;
  cart: CartItem[];
  subtotal: number;
  discountTotal: number;
  cartTotal: number;
  globalDiscount: number;
  paymentMethod: PaymentMethod;
  consumerCpf: string;
  cartVisible: boolean;
  onSearch: (value: string) => void;
  onAdd: (product: Product) => void;
  onQuantity: (productId: string, value: number) => void;
  onDiscount: (productId: string, value: number) => void;
  onRemove: (productId: string) => void;
  onGlobalDiscount: (value: number) => void;
  onPayment: (value: PaymentMethod) => void;
  onConsumerCpf: (value: string) => void;
  onFinish: (emitFiscal: boolean) => void;
  onToggleCart: () => void;
  canSell: boolean;
  canIssue: boolean;
  compactMode: boolean;
}) {
  const hasSearch = props.searchTerm.trim().length > 0;

  function addProductAndClearSearch(product: Product) {
    props.onAdd(product);
    props.onSearch("");
  }

  return (
    <section className={props.compactMode ? "pdv-layout pdv-compact" : "pdv-layout"}>
      <div className="pdv-products">
        <div className="toolbar">
          <label className="search-box">
            <Search size={18} />
            <input
              value={props.searchTerm}
              onChange={(event) => props.onSearch(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && props.products.length === 1) {
                  event.preventDefault();
                  addProductAndClearSearch(props.products[0]);
                }
              }}
              placeholder="Buscar por código, código de barras ou nome"
            />
          </label>
          <button className="secondary-button">
            <SlidersHorizontal size={17} />
            Filtros
          </button>
        </div>
        {!props.canSell && (
          <p className="hint">Seu cargo permite consultar o PDV, mas nao finalizar vendas.</p>
        )}

        {!hasSearch && <p className="empty-state">Aguardando busca do produto.</p>}
        {hasSearch && !props.products.length && <p className="empty-state">Nenhum produto encontrado.</p>}
        {hasSearch && props.products.length > 0 && (
        <div className="product-grid">
          {props.products.map((product) => {
            const fiscalIncomplete = !product.ncm || !product.cfop || (!product.csosn && !product.cst);
            return (
              <article className="product-card" key={product.id}>
                <div>
                  <span className="code">{product.codigo}</span>
                  <h3>{product.descricao}</h3>
                  <p>{product.categoria} | {product.marca}</p>
                </div>
                <div className="product-meta">
                  <strong>{formatMoney(product.precoVenda)}</strong>
                  <span className={product.estoqueAtual <= product.estoqueMinimo ? "stock low" : "stock"}>
                    Estoque {product.estoqueAtual}
                  </span>
                </div>
                {fiscalIncomplete && <span className="badge danger">Fiscal incompleto</span>}
                <button className="primary-button compact" disabled={!props.canSell} onClick={() => addProductAndClearSearch(product)}>
                  Adicionar
                </button>
              </article>
            );
          })}
        </div>
        )}
      </div>

      <CartPanel {...props} />

      <button className="floating-cart" onClick={props.onToggleCart}>
        <ShoppingCart size={19} />
        Carrinho {props.cart.length}
      </button>
    </section>
  );
}

function CartPanel(props: {
  cart: CartItem[];
  subtotal: number;
  discountTotal: number;
  cartTotal: number;
  globalDiscount: number;
  paymentMethod: PaymentMethod;
  consumerCpf: string;
  cartVisible: boolean;
  onQuantity: (productId: string, value: number) => void;
  onDiscount: (productId: string, value: number) => void;
  onRemove: (productId: string) => void;
  onGlobalDiscount: (value: number) => void;
  onPayment: (value: PaymentMethod) => void;
  onConsumerCpf: (value: string) => void;
  onFinish: (emitFiscal: boolean) => void;
  canSell: boolean;
  canIssue: boolean;
}) {
  const canFinalize = props.canSell && props.cart.length > 0;
  const paymentOptions: PaymentMethod[] = ["Dinheiro", "Pix", "Cartão de débito", "Cartão de crédito", "Outros"];

  return (
    <aside className={`cart-panel ${props.cartVisible ? "show-mobile" : ""}`}>
      <div className="cart-title">
        <div>
          <span className="eyebrow">Venda atual</span>
          <h2>Carrinho</h2>
        </div>
        <ReceiptText size={22} />
      </div>

      <div className="cart-items">
        {props.cart.length === 0 && <p className="empty-state">Nenhum produto adicionado.</p>}
        {props.cart.map((item) => (
          <div className="cart-item" key={item.product.id}>
            <div>
              <strong>{item.product.descricao}</strong>
              <span>{formatMoney(item.product.precoVenda)} | Estoque {item.product.estoqueAtual}</span>
            </div>
            <div className="cart-controls">
              <input
                type="number"
                min={1}
                max={item.product.estoqueAtual}
                value={item.quantidade}
                disabled={!props.canSell}
                onChange={(event) => props.onQuantity(item.product.id, Number(event.target.value))}
                aria-label="Quantidade"
              />
              <input
                type="number"
                min={0}
                step="0.01"
                value={item.desconto}
                disabled={!props.canSell}
                onChange={(event) => props.onDiscount(item.product.id, Number(event.target.value))}
                aria-label="Desconto"
              />
              <button className="icon-button danger" disabled={!props.canSell} onClick={() => props.onRemove(item.product.id)} aria-label="Remover">
                <Trash2 size={16} />
              </button>
            </div>
          </div>
        ))}
      </div>

      <label>
        CPF do consumidor
        <input disabled={!props.canSell} value={props.consumerCpf} onChange={(event) => props.onConsumerCpf(event.target.value)} placeholder="Opcional" />
      </label>

      <label>
        Desconto geral
        <input
          type="number"
          min={0}
          step="0.01"
          value={props.globalDiscount}
          disabled={!props.canSell}
          onChange={(event) => props.onGlobalDiscount(Number(event.target.value))}
        />
      </label>

      <div className="segmented">
        {paymentOptions.map((option) => (
          <button
            key={option}
            className={props.paymentMethod === option ? "selected" : ""}
            disabled={!props.canSell}
            onClick={() => props.onPayment(option)}
          >
            {option}
          </button>
        ))}
      </div>

      <div className="totals">
        <span>Subtotal <strong>{formatMoney(props.subtotal)}</strong></span>
        <span>Desconto <strong>{formatMoney(props.discountTotal)}</strong></span>
        <span className="grand-total">Total <strong>{formatMoney(props.cartTotal)}</strong></span>
      </div>

      {!props.canSell && <p className="hint">Perfil sem permissao para concluir venda.</p>}
      <button className="secondary-button full" disabled={!canFinalize} onClick={() => props.onFinish(false)}>
        Finalizar venda
      </button>
      <button className="primary-button full" disabled={!canFinalize || !props.canIssue} onClick={() => props.onFinish(true)}>
        Finalizar e emitir NFC-e
      </button>
    </aside>
  );
}

function SalesHistoryModule({
  sales,
  onCancel,
  onSettleStock,
  onPrintReceipt,
  restoreStockOnCancel,
  canSettleStock: canSettleStockPermission
}: {
  sales: SaleRecord[];
  onCancel: (sale: SaleRecord, motivo: string) => void;
  onSettleStock: (sale: SaleRecord) => void;
  onPrintReceipt: (sale: SaleRecord) => void;
  restoreStockOnCancel: boolean;
  canSettleStock: boolean;
}) {
  const [selectedSaleId, setSelectedSaleId] = useState(sales[0]?.id ?? "");
  const [cancelReason, setCancelReason] = useState("");
  const [filters, setFilters] = useState({
    query: "",
    startDate: "",
    endDate: "",
    operatorId: "",
    payment: "",
    saleStatus: "",
    fiscalStatus: ""
  });
  const operatorOptions = useMemo(() => Array.from(new Set(sales.map((sale) => sale.usuarioId).filter(Boolean))), [sales]);
  const paymentOptions = useMemo(() => Array.from(new Set(sales.map((sale) => sale.formaPagamento))), [sales]);
  const saleStatusOptions = useMemo(() => Array.from(new Set(sales.map((sale) => sale.statusVenda))), [sales]);
  const fiscalStatusOptions = useMemo(() => Array.from(new Set(sales.map((sale) => sale.statusFiscal))), [sales]);
  const filteredSales = useMemo(() => {
    const term = filters.query.trim().toLowerCase();
    return sales.filter((sale) => {
      const saleDay = sale.createdAt.slice(0, 10);
      const matchesSearch =
        !term ||
        sale.numero.toLowerCase().includes(term) ||
        sale.clienteCpf?.toLowerCase().includes(term) ||
        sale.itens.some((item) =>
          [item.descricao, item.codigo, item.codigoBarras ?? ""].some((value) => value.toLowerCase().includes(term))
        );

      return (
        matchesSearch &&
        (!filters.startDate || saleDay >= filters.startDate) &&
        (!filters.endDate || saleDay <= filters.endDate) &&
        (!filters.operatorId || sale.usuarioId === filters.operatorId) &&
        (!filters.payment || sale.formaPagamento === filters.payment) &&
        (!filters.saleStatus || sale.statusVenda === filters.saleStatus) &&
        (!filters.fiscalStatus || sale.statusFiscal === filters.fiscalStatus)
      );
    });
  }, [filters, sales]);
  const selectedSale = filteredSales.find((sale) => sale.id === selectedSaleId) ?? filteredSales[0];
  const totalSold = filteredSales.reduce((sum, sale) => sum + sale.total, 0);
  const fiscalBlocksCancel =
    selectedSale?.statusFiscal === "AUTORIZADA" ||
    selectedSale?.statusFiscal === "ENVIANDO" ||
    selectedSale?.statusFiscal === "CONTINGENCIA";
  const cancellable = selectedSale && selectedSale.statusVenda !== "CANCELADA" && !fiscalBlocksCancel;
  const canSettleStock = Boolean(canSettleStockPermission && selectedSale && selectedSale.statusVenda !== "CANCELADA" && !selectedSale.estoqueBaixado);
  const canSubmitCancel = Boolean(cancellable && cancelReason.trim().length >= 10);

  useEffect(() => {
    if (filteredSales.length && !filteredSales.some((sale) => sale.id === selectedSaleId)) {
      setSelectedSaleId(filteredSales[0].id);
    }
    if (!filteredSales.length && selectedSaleId) setSelectedSaleId("");
  }, [filteredSales, selectedSaleId]);

  useEffect(() => {
    setCancelReason("");
  }, [selectedSaleId]);

  return (
    <div className="sales-history-layout">
      <Panel title="Histórico de vendas" icon={ReceiptText}>
        <div className="sales-summary">
          <span>Vendas <strong>{filteredSales.length}</strong></span>
          <span>Total <strong>{formatMoney(totalSold)}</strong></span>
          <span>Ticket medio <strong>{formatMoney(totalSold / Math.max(filteredSales.length, 1))}</strong></span>
        </div>
        <div className="sales-filter-grid">
          <label>
            Busca
            <input value={filters.query} onChange={(event) => setFilters((current) => ({ ...current, query: event.target.value }))} placeholder="Venda, CPF, produto ou codigo" />
          </label>
          <label>
            Data inicial
            <input type="date" value={filters.startDate} onChange={(event) => setFilters((current) => ({ ...current, startDate: event.target.value }))} />
          </label>
          <label>
            Data final
            <input type="date" value={filters.endDate} onChange={(event) => setFilters((current) => ({ ...current, endDate: event.target.value }))} />
          </label>
          <label>
            Operador
            <select value={filters.operatorId} onChange={(event) => setFilters((current) => ({ ...current, operatorId: event.target.value }))}>
              <option value="">Todos</option>
              {operatorOptions.map((operatorId) => (
                <option value={operatorId} key={operatorId}>Operador {operatorId.slice(0, 8)}</option>
              ))}
            </select>
          </label>
          <label>
            Pagamento
            <select value={filters.payment} onChange={(event) => setFilters((current) => ({ ...current, payment: event.target.value }))}>
              <option value="">Todos</option>
              {paymentOptions.map((payment) => (
                <option value={payment} key={payment}>{payment}</option>
              ))}
            </select>
          </label>
          <label>
            Status venda
            <select value={filters.saleStatus} onChange={(event) => setFilters((current) => ({ ...current, saleStatus: event.target.value }))}>
              <option value="">Todos</option>
              {saleStatusOptions.map((status) => (
                <option value={status} key={status}>{status}</option>
              ))}
            </select>
          </label>
          <label>
            Status fiscal
            <select value={filters.fiscalStatus} onChange={(event) => setFilters((current) => ({ ...current, fiscalStatus: event.target.value }))}>
              <option value="">Todos</option>
              {fiscalStatusOptions.map((status) => (
                <option value={status} key={status}>{status}</option>
              ))}
            </select>
          </label>
          <button className="primary-button compact" onClick={() => exportSalesCsv(filteredSales, "coreflow-historico-vendas")}>
            <FileDown size={15} />
            Exportar CSV
          </button>
          <button className="secondary-button compact" onClick={() => setFilters({ query: "", startDate: "", endDate: "", operatorId: "", payment: "", saleStatus: "", fiscalStatus: "" })}>
            Limpar
          </button>
        </div>
        <div className="sales-list">
          {filteredSales.map((sale) => (
            <button
              className={selectedSale?.id === sale.id ? "sale-row active" : "sale-row"}
              key={sale.id}
              onClick={() => setSelectedSaleId(sale.id)}
            >
              <div>
                <strong>Venda {sale.numero}</strong>
                <span>{sale.data} | {sale.clienteCpf ? `CPF ${sale.clienteCpf}` : "Consumidor não identificado"}</span>
              </div>
              <span>{sale.formaPagamento}</span>
              <span className={`badge ${sale.statusVenda === "CANCELADA" ? "danger" : "success"}`}>{sale.statusVenda}</span>
              <span className={`badge ${statusTone[sale.statusFiscal]}`}>{sale.statusFiscal}</span>
              <strong>{formatMoney(sale.total)}</strong>
            </button>
          ))}
          {!filteredSales.length && <p className="empty-state">Nenhuma venda encontrada para os filtros aplicados.</p>}
        </div>
      </Panel>

      <Panel title="Detalhes da venda" icon={FileText}>
        {selectedSale ? (
          <div className="sale-detail">
            <div className="status-list">
              <StatusLine label="Número" status={selectedSale.numero} tone="info" />
              <StatusLine label="Data" status={selectedSale.data} tone="muted" />
              <StatusLine label="Pagamento" status={selectedSale.formaPagamento} tone="info" />
              <StatusLine label="Status venda" status={selectedSale.statusVenda} tone={selectedSale.statusVenda === "CANCELADA" ? "danger" : "success"} />
              <StatusLine label="Status fiscal" status={selectedSale.statusFiscal} tone={statusTone[selectedSale.statusFiscal]} />
              <StatusLine label="Estoque" status={selectedSale.estoqueBaixado ? "Baixado" : "Pendente"} tone={selectedSale.estoqueBaixado ? "success" : "warning"} />
              {selectedSale.canceladoEm && <StatusLine label="Cancelada em" status={selectedSale.canceladoEm} tone="danger" />}
            </div>
            <div className="sale-items">
              {selectedSale.itens.map((item) => (
                <article className="sale-item-row" key={item.id}>
                  <div>
                    <strong>{item.descricao}</strong>
                    <span>{item.codigo} | NCM {item.ncm ?? "-"} | CFOP {item.cfop ?? "-"}</span>
                  </div>
                  <span>{item.quantidade} x {formatMoney(item.valorUnitario)}</span>
                  <span>Desc. {formatMoney(item.desconto)}</span>
                  <strong>{formatMoney(item.total)}</strong>
                </article>
              ))}
            </div>
            <div className="totals">
              <span>Subtotal <strong>{formatMoney(selectedSale.subtotal)}</strong></span>
              <span>Desconto <strong>{formatMoney(selectedSale.descontoTotal)}</strong></span>
              <span className="grand-total">Total <strong>{formatMoney(selectedSale.total)}</strong></span>
            </div>
            <button className="primary-button full" disabled={!canSettleStock} onClick={() => onSettleStock(selectedSale)}>
              Baixar estoque desta venda
            </button>
            <button className="secondary-button full" onClick={() => onPrintReceipt(selectedSale)}>
              <Printer size={16} />
              Imprimir comprovante
            </button>
            {!selectedSale.estoqueBaixado && selectedSale.statusVenda !== "CANCELADA" && (
              <p className="hint">{canSettleStockPermission ? "Use esta ação quando a venda foi finalizada com baixa automática desativada." : "Seu cargo não permite baixar estoque manualmente."}</p>
            )}
            {selectedSale.motivoCancelamento && <p className="hint">Motivo: {selectedSale.motivoCancelamento}</p>}
            {cancellable && (
              <label className="input-stack">
                Motivo do cancelamento
                <textarea value={cancelReason} onChange={(event) => setCancelReason(event.target.value)} placeholder={restoreStockOnCancel ? "Descreva o motivo para auditoria e estorno de estoque" : "Descreva o motivo para auditoria do cancelamento"} />
              </label>
            )}
            <button className="danger-button full" disabled={!canSubmitCancel} onClick={() => onCancel(selectedSale, cancelReason.trim())}>
              {restoreStockOnCancel ? "Cancelar venda e estornar estoque" : "Cancelar venda"}
            </button>
            {!cancellable && <p className="hint">Venda com NFC-e autorizada, em envio, contingencia ou ja cancelada exige fluxo fiscal antes do estorno.</p>}
            {cancellable && !canSubmitCancel && <p className="hint">Informe um motivo com pelo menos 10 caracteres.</p>}
          </div>
        ) : (
          <p className="empty-state">Selecione uma venda para ver detalhes.</p>
        )}
      </Panel>
    </div>
  );
}

export function ProductsModule({
  products,
  empresaId,
  empresaCnpj,
  receivedTokenConfigured,
  onCreateProduct,
  onEditProduct,
  onImportInvoiceProducts,
  canManage,
  blockReason,
  licenseMessage
}: {
  products: Product[];
  empresaId?: string;
  empresaCnpj?: string;
  receivedTokenConfigured?: boolean;
  onCreateProduct: (input: Omit<ProductInput, "empresaId">) => Promise<boolean>;
  onEditProduct?: (product: Product) => void;
  onImportInvoiceProducts: (items: InvoiceProductImportInput[]) => void | Promise<void>;
  canManage: boolean;
  blockReason: "role" | "individual" | "license" | null;
  licenseMessage: string;
}) {
  const [isCreating, setIsCreating] = useState(false);

  return (
    <div className="module-grid">
      <ProductCatalogPanel title="Produtos cadastrados" products={products}
        canEditProduct={canManage && Boolean(onEditProduct)} onEditProduct={onEditProduct} />
      {canManage ? (
        <>
          <div className="entry-actions">
            <button className="primary-button compact" onClick={() => setIsCreating(true)}>
              Novo produto
            </button>
          </div>
          <ProductDocumentImportPanel products={products} empresaId={empresaId} empresaCnpj={empresaCnpj} receivedTokenConfigured={receivedTokenConfigured} onImportInvoiceProducts={onImportInvoiceProducts} />
          {isCreating && (
            <div className="modal-backdrop" role="presentation" onMouseDown={() => setIsCreating(false)}>
              <section className="modal-card product-modal" role="dialog" aria-modal="true" aria-label="Novo produto" onMouseDown={(event) => event.stopPropagation()}>
                <div className="modal-header">
                  <div>
                    <span className="eyebrow">Entrada de notas</span>
                    <h2>Novo produto</h2>
                  </div>
                  <button className="icon-button" aria-label="Fechar" onClick={() => setIsCreating(false)}>
                    <X size={18} />
                  </button>
                </div>
                <ProductForm
                  onCreateProduct={async (input) => {
                    const created = await onCreateProduct(input);
                    if (created) setIsCreating(false);
                    return created;
                  }}
                  embedded
                />
              </section>
            </div>
          )}
        </>
      ) : (
        <Panel title="Entrada de notas" icon={Package}>
          <p className="hint">
            {blockReason === "license"
              ? `Entrada de notas indisponível para esta empresa: ${licenseMessage}`
              : blockReason === "individual"
                ? "A permissão individual para cadastrar produtos foi restringida pelo Core Admin."
                : "Seu cargo permite consultar produtos, mas não cadastrar ou importar notas."}
          </p>
        </Panel>
      )}
    </div>
  );
}

function ProductImportPanel({ onImportProducts }: { onImportProducts: (inputs: Omit<ProductInput, "empresaId">[]) => void }) {
  const [fileName, setFileName] = useState("");
  const [parsed, setParsed] = useState<CsvProductImport>({ valid: [], errors: [] });

  async function handleFile(file: File | undefined) {
    if (!file) return;
    setFileName(file.name);
    const text = await file.text();
    setParsed(parseProductsCsv(text));
  }

  return (
    <Panel title="Importar produtos CSV" icon={FileText}>
      <div className="import-box">
        <label className="file-drop">
          <input
            type="file"
            accept=".csv,text/csv"
            onChange={(event) => handleFile(event.target.files?.[0])}
          />
          <span>{fileName || "Selecionar arquivo CSV"}</span>
        </label>
        <p className="hint">
          Colunas aceitas: codigo, codigo_barras, descricao, categoria, marca, preco_custo, preco_venda, estoque_atual, estoque_minimo, unidade, ncm, cest, cfop, origem, csosn, cst.
        </p>
        <div className="import-summary">
          <span className="badge success">{parsed.valid.length} válido(s)</span>
          <span className={`badge ${parsed.errors.length ? "danger" : "neutral"}`}>{parsed.errors.length} erro(s)</span>
        </div>
        {parsed.errors.length > 0 && (
          <div className="import-errors">
            {parsed.errors.slice(0, 4).map((error) => (
              <span key={error}>{error}</span>
            ))}
            {parsed.errors.length > 4 && <span>Mais {parsed.errors.length - 4} erro(s).</span>}
          </div>
        )}
        <button
          className="primary-button full"
          type="button"
          disabled={!parsed.valid.length}
          onClick={() => {
            onImportProducts(parsed.valid);
            setParsed({ valid: [], errors: [] });
            setFileName("");
          }}
        >
          Importar produtos válidos
        </button>
      </div>
    </Panel>
  );
}

function ProductDocumentImportPanel({
  products,
  empresaId,
  empresaCnpj,
  receivedTokenConfigured,
  onImportInvoiceProducts
}: {
  products: Product[];
  empresaId?: string;
  empresaCnpj?: string;
  receivedTokenConfigured?: boolean;
  onImportInvoiceProducts: (items: InvoiceProductImportInput[]) => void | Promise<void>;
}) {
  const [source, setSource] = useState<"arquivo" | "focus">("arquivo");
  const [submitting, setSubmitting] = useState(false);
  const [fileName, setFileName] = useState("");
  const [parsed, setParsed] = useState<StockXmlImport>({ items: [], errors: [] });
  const [salePrices, setSalePrices] = useState<Record<string, string>>({});

  function findExistingProduct(item: StockXmlItem) {
    const code = item.codigo.trim().toLowerCase();
    const barcode = item.codigoBarras?.trim().toLowerCase();
    return products.find((product) => {
      const productCode = product.codigo.trim().toLowerCase();
      const productBarcode = product.codigoBarras?.trim().toLowerCase();
      return productCode === code || Boolean(barcode && productBarcode === barcode);
    });
  }

  function itemKey(item: StockXmlItem, index: number) {
    return `${index}-${item.codigo}-${item.codigoBarras ?? ""}-${item.descricao}`;
  }

  function applyParsedImport(result: StockXmlImport) {
    setParsed(result);
    setSalePrices(
      Object.fromEntries(
        result.items.map((item, index) => {
          const existing = findExistingProduct(item);
          return [itemKey(item, index), existing?.precoVenda && existing.precoVenda > 0 ? String(existing.precoVenda) : ""];
        })
      )
    );
  }

  function clearParsedImport() {
    setParsed({ items: [], errors: [] });
    setSalePrices({});
    setFileName("");
  }

  async function handleFile(file: File | undefined) {
    if (!file) return;
    clearParsedImport();
    setFileName(file.name);
    if (file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf")) {
      applyParsedImport(await parseStockPdf(file));
      return;
    }

    applyParsedImport(parseStockXml(await file.text()));
  }

  function handleFocusXml(xml: string, chave: string) {
    const result = parseStockXml(xml);
    if (result.errors.length || !result.items.length) throw new Error("O XML recebido não contém itens válidos para entrada.");
    if (result.chaveAcesso !== chave || result.destinatarioCnpj !== empresaCnpj?.replace(/\D/g, "")) {
      throw new Error("A chave ou o CNPJ destinatário do XML não confere com esta empresa.");
    }
    setFileName(`Focus: ${chave}`);
    applyParsedImport(result);
  }

  const seenCodes = new Set<string>();
  const candidates = parsed.items.map((item, index) => {
    const key = itemKey(item, index);
    const code = item.codigo.trim().toLowerCase();
    const existingProduct = findExistingProduct(item);
    const duplicatedInFile = seenCodes.has(code);
    seenCodes.add(code);
    const hasFiscal = Boolean(item.ncm);
    const salePrice = parseCsvNumber(salePrices[key], NaN);
    const hasSalePrice = Number.isFinite(salePrice) && salePrice > 0;
    const canImport = !duplicatedInFile && hasSalePrice && Boolean(existingProduct || hasFiscal);

    return { item, key, existingProduct, duplicatedInFile, hasFiscal, salePrice, hasSalePrice, canImport };
  });
  const importableItems: InvoiceProductImportInput[] = candidates
    .filter((candidate) => candidate.canImport)
    .map((candidate) => ({
      ...candidate.item,
      precoVenda: candidate.salePrice,
      produtoId: candidate.existingProduct?.id,
      produtoDescricao: candidate.existingProduct?.descricao,
      documentoOrigem: parsed.chaveAcesso || parsed.numero || fileName || undefined
    }));
  const pendingPriceCount = candidates.filter((candidate) => !candidate.duplicatedInFile && Boolean(candidate.existingProduct || candidate.hasFiscal) && !candidate.hasSalePrice).length;
  const blockedCount = candidates.length - importableItems.length;

  return (
    <Panel title="Entrada por nota fiscal" icon={FileText}>
      <div className="import-box">
        <div className="segmented invoice-source-tabs" role="tablist" aria-label="Origem da nota">
          <button type="button" role="tab" aria-selected={source === "arquivo"} className={source === "arquivo" ? "selected" : ""} onClick={() => { clearParsedImport(); setSource("arquivo"); }}>Arquivo XML/PDF</button>
          <button type="button" role="tab" aria-selected={source === "focus"} className={source === "focus" ? "selected" : ""} onClick={() => { clearParsedImport(); setSource("focus"); }}>Buscar na Focus</button>
        </div>
        {source === "arquivo" ? (
          <label className="file-drop">
            <input type="file" accept=".xml,.pdf,application/xml,text/xml,application/pdf" onChange={(event) => handleFile(event.target.files?.[0])} />
            <span>{fileName || "Selecionar XML ou PDF da NF-e"}</span>
          </label>
        ) : empresaId ? (
          <FocusReceivedNotesBrowser key={empresaId} empresaId={empresaId} configured={receivedTokenConfigured} onClear={clearParsedImport} onXml={handleFocusXml} />
        ) : <p className="hint">A busca na Focus exige uma empresa conectada.</p>}
        <p className="hint">Depois da leitura da nota, informe o valor de venda de cada item. Produto novo e criado com estoque inicial; produto ja cadastrado atualiza preco de venda e recebe entrada no estoque.</p>
        <div className="import-summary">
          <span className="badge success">{importableItems.length} pronto(s)</span>
          <span className={`badge ${pendingPriceCount ? "warning" : "neutral"}`}>{pendingPriceCount} sem valor de venda</span>
          <span className={`badge ${blockedCount ? "warning" : "neutral"}`}>{blockedCount} pendente(s)</span>
          <span className={`badge ${parsed.errors.length ? "danger" : "neutral"}`}>{parsed.errors.length} erro(s)</span>
        </div>
        {(parsed.numero || parsed.emitente || parsed.total !== undefined) && (
          <div className="status-list">
            {parsed.numero && <StatusLine label="Nota" status={parsed.numero} tone="info" />}
            {parsed.emitente && <StatusLine label="Emitente" status={parsed.emitente} tone="muted" />}
            {parsed.total !== undefined && <StatusLine label="Valor XML/PDF" status={formatMoney(parsed.total)} tone="success" />}
          </div>
        )}
        {parsed.errors.length > 0 && (
          <div className="import-errors">
            {parsed.errors.slice(0, 4).map((error) => (
              <span key={error}>{error}</span>
            ))}
          </div>
        )}
        {candidates.length > 0 && (
          <div className="xml-item-list">
            {candidates.map(({ item, key, existingProduct, duplicatedInFile, hasFiscal, hasSalePrice }) => {
              const status = duplicatedInFile
                ? "Duplicado no arquivo"
                : !existingProduct && !hasFiscal
                  ? "Sem NCM"
                  : !hasSalePrice
                    ? "Informe venda"
                    : existingProduct
                      ? "Atualiza preco + estoque"
                      : "Sera criado";
              const tone = duplicatedInFile || (!existingProduct && !hasFiscal) || !hasSalePrice ? "warning" : "success";
              return (
                <article className="xml-item-row" key={key}>
                  <div>
                    <strong>{item.descricao}</strong>
                    <span>
                      {item.codigo} | NCM {item.ncm || "-"} | {item.quantidade} {item.unidade ?? "UN"} | Custo {formatMoney(item.valorUnitario)}
                      {existingProduct ? ` | Atual ${formatMoney(existingProduct.precoVenda)} | Estoque ${existingProduct.estoqueAtual}` : ""}
                    </span>
                  </div>
                  <input
                    className="xml-price-input"
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder="Valor de venda"
                    value={salePrices[key] ?? ""}
                    onChange={(event) => setSalePrices((current) => ({ ...current, [key]: event.target.value }))}
                  />
                  <span className={`badge ${tone}`}>{status}</span>
                </article>
              );
            })}
          </div>
        )}
        <button
          className="primary-button full"
          type="button"
          disabled={submitting || !importableItems.length || pendingPriceCount > 0}
          onClick={async () => {
            if (submitting) return;
            setSubmitting(true);
            try {
              await onImportInvoiceProducts(importableItems);
              clearParsedImport();
            } finally {
              setSubmitting(false);
            }
          }}
        >
          {submitting ? "Lançando entrada..." : "Confirmar preços e lançar entrada"}
        </button>
        {importableItems.length > 0 && <p className="hint">Confirme que esta nota ainda não foi lançada. Repetir a entrada soma o estoque novamente.</p>}
      </div>
    </Panel>
  );
}

export function ProductForm({ onCreateProduct, embedded = false }: { onCreateProduct: (input: Omit<ProductInput, "empresaId">) => Promise<boolean>; embedded?: boolean }) {
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    codigo: "",
    codigoBarras: "",
    descricao: "",
    categoria: "",
    marca: "",
    precoCusto: "0",
    precoVenda: "",
    estoqueAtual: "0",
    estoqueMinimo: "0",
    unidade: "UN",
    ...emptyFiscalFields(),
    aliquotaIcms: "",
    unidadeComercialFiscal: "UN"
  });

  const formContent = (
      <form
        className="entity-form"
        onSubmit={async (event) => {
          event.preventDefault();
          if (saving) return;
          setSaving(true);
          try {
            const created = await onCreateProduct({
              codigo: form.codigo,
              codigoBarras: form.codigoBarras,
              descricao: form.descricao,
              categoria: form.categoria,
              marca: form.marca,
              precoCusto: Number(form.precoCusto),
              precoVenda: Number(form.precoVenda),
              estoqueAtual: Number(form.estoqueAtual),
              estoqueMinimo: Number(form.estoqueMinimo),
              unidade: form.unidade,
              ncm: form.ncm,
              cest: form.cest,
              cfop: form.cfop,
              origem: form.origem,
              csosn: form.csosn,
              cst: form.cst,
              aliquotaIcms: form.aliquotaIcms ? Number(form.aliquotaIcms) : undefined,
              unidadeComercialFiscal: form.unidadeComercialFiscal
            });
            if (created && !embedded) setForm((current) => ({ ...current, codigo: "", codigoBarras: "", descricao: "", precoVenda: "", ncm: "" }));
          } finally {
            setSaving(false);
          }
        }}
      >
        <input required placeholder="Código interno" value={form.codigo} onChange={(e) => setForm({ ...form, codigo: e.target.value })} />
        <input placeholder="Código de barras" value={form.codigoBarras} onChange={(e) => setForm({ ...form, codigoBarras: e.target.value })} />
        <input required placeholder="Descrição" value={form.descricao} onChange={(e) => setForm({ ...form, descricao: e.target.value })} />
        <div className="product-stock-fields">
          <label>Saldo inicial
            <input required type="number" min="0" step="0.001" value={form.estoqueAtual} onChange={(e) => setForm({ ...form, estoqueAtual: e.target.value })} />
          </label>
          <label>Estoque mínimo
            <input required type="number" min="0" step="0.001" value={form.estoqueMinimo} onChange={(e) => setForm({ ...form, estoqueMinimo: e.target.value })} />
          </label>
        </div>
        <div className="inline-fields">
          <input placeholder="Categoria" value={form.categoria} onChange={(e) => setForm({ ...form, categoria: e.target.value })} />
          <input placeholder="Marca" value={form.marca} onChange={(e) => setForm({ ...form, marca: e.target.value })} />
        </div>
        <div className="inline-fields">
          <input required type="number" min="0" step="0.01" placeholder="Custo" value={form.precoCusto} onChange={(e) => setForm({ ...form, precoCusto: e.target.value })} />
          <input required type="number" min="0.01" step="0.01" placeholder="Venda" value={form.precoVenda} onChange={(e) => setForm({ ...form, precoVenda: e.target.value })} />
        </div>
        <div className="inline-fields">
          <input required placeholder="Unidade" value={form.unidade} onChange={(e) => setForm({ ...form, unidade: e.target.value.toUpperCase() })} />
          <input required placeholder="Unidade fiscal" value={form.unidadeComercialFiscal} onChange={(e) => setForm({ ...form, unidadeComercialFiscal: e.target.value.toUpperCase() })} />
        </div>
        <ProductFiscalFields value={form} onChange={(patch) => setForm((current) => ({ ...current, ...patch }))} />
        <input type="number" min="0" step="0.01" placeholder="Alíquota ICMS" value={form.aliquotaIcms} onChange={(e) => setForm({ ...form, aliquotaIcms: e.target.value })} />
        <button className="primary-button full" type="submit" disabled={saving}>{saving ? "Cadastrando..." : "Cadastrar produto"}</button>
      </form>
  );

  if (embedded) return formContent;

  return (
    <Panel title="Novo produto" icon={Package}>
      {formContent}
    </Panel>
  );
}

function ProductCatalogPanel({ title, products, canEditProduct, canStockEntry = false, onEditProduct, onStockEntry }: {
  title: string;
  products: Product[];
  canEditProduct: boolean;
  canStockEntry?: boolean;
  onEditProduct?: (product: Product) => void;
  onStockEntry?: (product: Product) => void;
}) {
  const [query, setQuery] = useState("");
  const term = query.trim().toLocaleLowerCase("pt-BR");
  const visible = term ? products.filter((product) =>
    [product.codigo, product.codigoBarras, product.descricao].some((value) => value.toLocaleLowerCase("pt-BR").includes(term))) : products;

  return (
    <Panel title={title} icon={Boxes}>
      <div className="product-list-toolbar">
        <input aria-label="Buscar produto" placeholder="Buscar por código, descrição ou código de barras"
          value={query} onChange={(event) => setQuery(event.target.value)} />
        <span>{visible.length} produto(s)</span>
      </div>
      <div className="table-wrap">
        <table>
          <thead><tr><th>Código</th><th>Produto</th><th>Venda</th><th>Atual</th><th>Mínimo</th><th>Alerta</th><th>Ações</th></tr></thead>
          <tbody>{visible.map((product) => <tr key={product.id}>
            <td>{product.codigo}</td><td>{product.descricao}</td><td>{formatMoney(product.precoVenda)}</td>
            <td>{product.estoqueAtual}</td><td>{product.estoqueMinimo}</td>
            <td>{product.estoqueAtual <= product.estoqueMinimo ? "Estoque baixo" : "Normal"}</td>
            <td><div className="product-row-actions">
              {canEditProduct && onEditProduct && <button type="button" className="icon-button" title="Editar produto"
                aria-label={`Editar ${product.descricao}`} onClick={() => onEditProduct(product)}><Pencil size={16} /></button>}
              {canStockEntry && onStockEntry && <button type="button" className="secondary-button compact"
                onClick={() => onStockEntry(product)}>Entrada</button>}
            </div></td>
          </tr>)}</tbody>
        </table>
      </div>
      {!visible.length && <p className="empty-state">Nenhum produto encontrado.</p>}
    </Panel>
  );
}

export function StockModule({ products, canEditProduct, canStockEntry, onEditProduct, onStockEntry }: {
  products: Product[];
  canEditProduct: boolean;
  canStockEntry: boolean;
  onEditProduct: (product: Product) => void;
  onStockEntry: (product: Product) => void;
}) {
  return <div className="module-grid"><ProductCatalogPanel title="Estoque atual" products={products}
    canEditProduct={canEditProduct} canStockEntry={canStockEntry}
    onEditProduct={onEditProduct} onStockEntry={onStockEntry} /></div>;
}

export function ProductEditDialog({ product, onSave, onClose }: {
  product: Product;
  onSave: (input: Omit<ProductEditInput, "empresaId" | "productId">) => Promise<boolean>;
  onClose: () => void;
}) {
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    codigo: product.codigo, codigoBarras: product.codigoBarras, descricao: product.descricao,
    categoria: product.categoria, marca: product.marca,
    precoCusto: String(product.precoCusto), precoVenda: String(product.precoVenda),
    estoqueMinimo: String(product.estoqueMinimo), unidade: product.unidade
  });
  return <div className="modal-backdrop" role="presentation" onMouseDown={() => { if (!saving) onClose(); }}>
    <section className="modal-card product-modal" role="dialog" aria-modal="true" aria-label="Editar produto"
      onMouseDown={(event) => event.stopPropagation()}>
      <div className="modal-header"><h2>Editar produto</h2>
        <button type="button" className="icon-button" aria-label="Fechar" disabled={saving} onClick={onClose}><X size={18} /></button>
      </div>
      <form className="entity-form" onSubmit={async (event) => {
        event.preventDefault();
        if (saving) return;
        setSaving(true);
        try {
          await onSave({
            codigo: form.codigo.trim(), codigoBarras: form.codigoBarras.trim(), descricao: form.descricao.trim(),
            categoria: form.categoria.trim(), marca: form.marca.trim(),
            precoCusto: Number(form.precoCusto), precoVenda: Number(form.precoVenda),
            estoqueMinimo: Number(form.estoqueMinimo), unidade: form.unidade.trim().toUpperCase()
          });
        } finally { setSaving(false); }
      }}>
        <label>Código interno<input required value={form.codigo} onChange={(event) => setForm({ ...form, codigo: event.target.value })} /></label>
        <label>Código de barras<input value={form.codigoBarras} onChange={(event) => setForm({ ...form, codigoBarras: event.target.value })} /></label>
        <label>Descrição<input required value={form.descricao} onChange={(event) => setForm({ ...form, descricao: event.target.value })} /></label>
        <div className="product-stock-fields">
          <label>Categoria<input value={form.categoria} onChange={(event) => setForm({ ...form, categoria: event.target.value })} /></label>
          <label>Marca<input value={form.marca} onChange={(event) => setForm({ ...form, marca: event.target.value })} /></label>
          <label>Custo<input required type="number" min="0" step="0.01" value={form.precoCusto} onChange={(event) => setForm({ ...form, precoCusto: event.target.value })} /></label>
          <label>Venda<input required type="number" min="0.01" step="0.01" value={form.precoVenda} onChange={(event) => setForm({ ...form, precoVenda: event.target.value })} /></label>
          <label>Estoque mínimo<input required type="number" min="0" step="0.001" value={form.estoqueMinimo} onChange={(event) => setForm({ ...form, estoqueMinimo: event.target.value })} /></label>
          <label>Unidade<input required value={form.unidade} onChange={(event) => setForm({ ...form, unidade: event.target.value.toUpperCase() })} /></label>
        </div>
        <p className="hint">Saldo atual: {product.estoqueAtual}</p>
        <div className="modal-actions"><button type="button" className="secondary-button" disabled={saving} onClick={onClose}>Cancelar</button>
          <button type="submit" className="primary-button" disabled={saving}><Save size={16} />{saving ? "Salvando..." : "Salvar"}</button></div>
      </form>
    </section>
  </div>;
}

export function StockEntryDialog({ product, onSave, onClose }: {
  product: Product;
  onSave: (input: { produtoId: string; tipo: string; quantidade: number; observacao?: string }) => Promise<boolean>;
  onClose: () => void;
}) {
  const [quantity, setQuantity] = useState("");
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  return <div className="modal-backdrop" role="presentation" onMouseDown={() => { if (!saving) onClose(); }}>
    <section className="modal-card product-modal" role="dialog" aria-modal="true" aria-label="Entrada de estoque"
      onMouseDown={(event) => event.stopPropagation()}>
      <div className="modal-header"><div><h2>Entrada de estoque</h2><span>{product.descricao}</span></div>
        <button type="button" className="icon-button" aria-label="Fechar" disabled={saving} onClick={onClose}><X size={18} /></button></div>
      <form className="entity-form" onSubmit={async (event) => {
        event.preventDefault();
        if (saving || !Number.isFinite(Number(quantity)) || Number(quantity) <= 0) return;
        setSaving(true);
        try { await onSave({ produtoId: product.id, tipo: "ENTRADA_MANUAL", quantidade: Number(quantity), observacao: reason.trim() }); }
        finally { setSaving(false); }
      }}>
        <p className="hint">Saldo atual: {product.estoqueAtual}</p>
        <label>Quantidade recebida<input required autoFocus type="number" min="0.001" step="0.001"
          value={quantity} onChange={(event) => setQuantity(event.target.value)} /></label>
        <label>Origem da entrada<textarea required value={reason} onChange={(event) => setReason(event.target.value)}
          placeholder="Ex.: contagem física ou compra recebida" /></label>
        <div className="modal-actions"><button type="button" className="secondary-button" disabled={saving} onClick={onClose}>Cancelar</button>
          <button type="submit" className="primary-button" disabled={saving}>{saving ? "Registrando..." : "Registrar entrada"}</button></div>
      </form>
    </section>
  </div>;
}

function StockXmlImportPanel({
  products,
  onImportXml,
  canManage
}: {
  products: Product[];
  onImportXml: (items: StockXmlMovementInput[]) => void;
  canManage: boolean;
}) {
  const [fileName, setFileName] = useState("");
  const [parsed, setParsed] = useState<StockXmlImport>({ items: [], errors: [] });

  async function handleFile(file: File | undefined) {
    if (!file) return;
    setFileName(file.name);
    if (file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf")) {
      setParsed(await parseStockPdf(file));
      return;
    }

    setParsed(parseStockXml(await file.text()));
  }

  const matchedItems = parsed.items.map((item) => {
    const code = item.codigo.trim().toLowerCase();
    const barcode = item.codigoBarras?.trim().toLowerCase();
    const product = products.find((candidate) => {
      const productCode = candidate.codigo.trim().toLowerCase();
      const productBarcode = candidate.codigoBarras?.trim().toLowerCase();
      return productCode === code || Boolean(barcode && productBarcode === barcode);
    });

    return { ...item, product };
  });
  const importableItems: StockXmlMovementInput[] = matchedItems
    .filter((item): item is StockXmlItem & { product: Product } => Boolean(item.product))
    .map((item) => ({
      codigo: item.codigo,
      codigoBarras: item.codigoBarras,
      descricao: item.descricao,
      quantidade: item.quantidade,
      valorUnitario: item.valorUnitario,
      valorTotal: item.valorTotal,
      unidade: item.unidade,
      produtoId: item.product.id,
      produtoDescricao: item.product.descricao,
      documentoOrigem: parsed.chaveAcesso ?? parsed.numero
    }));
  const missingCount = matchedItems.length - importableItems.length;

  return (
    <Panel title="Importar XML/PDF da nota" icon={FileText}>
      {canManage ? (
        <div className="import-box">
          <label className="file-drop">
            <input type="file" accept=".xml,.pdf,application/xml,text/xml,application/pdf" onChange={(event) => handleFile(event.target.files?.[0])} />
            <span>{fileName || "Selecionar XML ou PDF da NF-e"}</span>
          </label>
          <p className="hint">O sistema lê código, descrição, quantidade e valor dos itens no XML ou DANFE PDF. O vínculo é feito pelo código interno ou código de barras do produto cadastrado.</p>
          <div className="import-summary">
            <span className="badge success">{importableItems.length} encontrado(s)</span>
            <span className={`badge ${missingCount ? "warning" : "neutral"}`}>{missingCount} sem produto</span>
            <span className={`badge ${parsed.errors.length ? "danger" : "neutral"}`}>{parsed.errors.length} erro(s)</span>
          </div>
          {(parsed.numero || parsed.emitente || parsed.total !== undefined) && (
            <div className="status-list">
              {parsed.numero && <StatusLine label="Nota" status={parsed.numero} tone="info" />}
              {parsed.emitente && <StatusLine label="Emitente" status={parsed.emitente} tone="muted" />}
              {parsed.total !== undefined && <StatusLine label="Valor XML" status={formatMoney(parsed.total)} tone="success" />}
            </div>
          )}
          {parsed.errors.length > 0 && (
            <div className="import-errors">
              {parsed.errors.slice(0, 4).map((error) => (
                <span key={error}>{error}</span>
              ))}
            </div>
          )}
          {matchedItems.length > 0 && (
            <div className="xml-item-list">
              {matchedItems.map((item) => (
                <article className="xml-item-row" key={`${item.codigo}-${item.descricao}`}>
                  <div>
                    <strong>{item.descricao}</strong>
                    <span>{item.codigo} | {item.quantidade} {item.unidade ?? "UN"} | Unit. {formatMoney(item.valorUnitario)} | Total {formatMoney(item.valorTotal)}</span>
                  </div>
                  <span className={`badge ${item.product ? "success" : "danger"}`}>{item.product ? item.product.descricao : "Produto não encontrado"}</span>
                </article>
              ))}
            </div>
          )}
          <button
            className="primary-button full"
            type="button"
            disabled={!importableItems.length}
            onClick={() => {
              onImportXml(importableItems);
              setParsed({ items: [], errors: [] });
              setFileName("");
            }}
          >
            Lançar entrada dos itens encontrados
          </button>
        </div>
      ) : (
        <p className="hint">Seu cargo permite consultar estoque, mas não importar XML.</p>
      )}
    </Panel>
  );
}

function CustomersModule({
  customers,
  onCreateCustomer,
  canManage
}: {
  customers: Customer[];
  onCreateCustomer: (input: Omit<Customer, "id">) => void;
  canManage: boolean;
}) {
  const [form, setForm] = useState({
    nome: "",
    cpfCnpj: "",
    telefone: "",
    email: "",
    endereco: "",
    observacoes: ""
  });
  const [isCreating, setIsCreating] = useState(false);
  const [search, setSearch] = useState("");
  const filteredCustomers = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return customers;
    return customers.filter((customer) =>
      [customer.nome, customer.cpfCnpj ?? "", customer.telefone ?? "", customer.email ?? ""].some((value) =>
        value.toLowerCase().includes(term)
      )
    );
  }, [customers, search]);

  function submitCustomer() {
    onCreateCustomer(form);
    setForm({ nome: "", cpfCnpj: "", telefone: "", email: "", endereco: "", observacoes: "" });
    setIsCreating(false);
  }

  return (
    <div className="module-grid">
      <Panel
        title="Clientes"
        icon={Users}
        action={
          <button className="primary-button compact" disabled={!canManage} onClick={() => setIsCreating(true)}>
            Criar cliente
          </button>
        }
      >
        <div className="customer-toolbar">
          <label className="search-box">
            <Search size={18} />
            <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar por nome, CPF/CNPJ, telefone ou e-mail" />
          </label>
          <span className="badge info">{filteredCustomers.length} cliente(s)</span>
        </div>
        {!canManage && <p className="hint">Seu cargo permite consultar clientes, mas não cadastrar novos registros.</p>}
        <div className="customer-list">
          {filteredCustomers.map((customer) => (
            <article className="customer-row" key={customer.id}>
              <div>
                <strong>{customer.nome}</strong>
                <span>{customer.cpfCnpj || "CPF/CNPJ não informado"}</span>
              </div>
              <span>{customer.telefone || "-"}</span>
              <span>{customer.email || "-"}</span>
              <small>{customer.endereco || "Sem endereço"}</small>
            </article>
          ))}
          {!filteredCustomers.length && <p className="empty-state">Nenhum cliente encontrado.</p>}
        </div>
      </Panel>
      {isCreating && (
        <div className="modal-backdrop" role="presentation" onMouseDown={() => setIsCreating(false)}>
          <section className="modal-card customer-modal" role="dialog" aria-modal="true" aria-label="Criar cliente" onMouseDown={(event) => event.stopPropagation()}>
            <div className="modal-header">
              <div>
                <span className="eyebrow">Cadastro comercial</span>
                <h2>Criar cliente</h2>
              </div>
              <button className="icon-button" aria-label="Fechar" onClick={() => setIsCreating(false)}>
                <X size={18} />
              </button>
            </div>
            <form
              className="entity-form"
              onSubmit={(event) => {
                event.preventDefault();
                submitCustomer();
              }}
            >
              <input required placeholder="Nome ou razão social" value={form.nome} onChange={(e) => setForm({ ...form, nome: e.target.value })} />
              <div className="inline-fields">
                <input placeholder="CPF/CNPJ" value={form.cpfCnpj} onChange={(e) => setForm({ ...form, cpfCnpj: e.target.value })} />
                <input placeholder="Telefone" value={form.telefone} onChange={(e) => setForm({ ...form, telefone: e.target.value })} />
              </div>
              <input type="email" placeholder="E-mail" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
              <input placeholder="Endereço opcional" value={form.endereco} onChange={(e) => setForm({ ...form, endereco: e.target.value })} />
              <textarea placeholder="Observações" value={form.observacoes} onChange={(e) => setForm({ ...form, observacoes: e.target.value })} />
              <div className="modal-actions">
                <button className="secondary-button" type="button" onClick={() => setIsCreating(false)}>Cancelar</button>
                <button className="primary-button" type="submit">Salvar cliente</button>
              </div>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}

function FiscalDocumentsModule({
  documents,
  onAction,
  onFiles,
  onRetry,
  canIssue,
  canCancel
}: {
  documents: FiscalDocument[];
  onAction: (action: "consultar-nfce" | "cancelar-nfce", document: FiscalDocument) => Promise<void>;
  onFiles: (document: FiscalDocument) => void;
  onRetry: (saleId: string) => void;
  canIssue: boolean;
  canCancel: boolean;
}) {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [busyId, setBusyId] = useState("");
  const filtered = documents.filter((document) => (!status || document.status === status) &&
    [document.venda, document.cliente, document.cpf ?? "", document.numero ?? "", document.chave ?? ""].some((value) => String(value).toLowerCase().includes(query.trim().toLowerCase())));
  return (
    <Panel title="Histórico fiscal NFC-e modelo 65" icon={ReceiptText}>
      <div className="fiscal-history-filters">
        <label>Buscar nota<input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Venda, número, cliente, CPF ou chave" /></label>
        <label>Status<select value={status} onChange={(event) => setStatus(event.target.value)}><option value="">Todos</option>{Object.keys(statusTone).map((value) => <option key={value} value={value}>{value}</option>)}</select></label>
      </div>
      <div className="document-list">
        {filtered.map((document) => (
          <article className="document-card" key={document.id}>
            <div>
              <span className="eyebrow">{document.venda} | {document.data}</span>
              <h3>{document.cliente}</h3>
              <p>{document.cpf ?? "CPF não informado"} | {formatMoney(document.total)} | {document.formaPagamento}</p>
              {document.numero && <p>NFC-e nº {document.numero} · Série {document.serie ?? "-"}</p>}
              {document.protocolo && <p className="mono">Protocolo {document.protocolo}</p>}
              {document.chave && <p className="mono">Chave {document.chave}</p>}
              {document.motivo && <p className="rejection">{document.motivo}</p>}
            </div>
            <div className="document-actions">
              <span className={`badge ${statusTone[document.status]}`}>{document.status}</span>
              <button className="secondary-button compact" disabled={Boolean(busyId)} onClick={async () => { setBusyId(document.id); try { await onAction("consultar-nfce", document); } finally { setBusyId(""); } }}>
                <RefreshCcw size={15} />
                Consultar
              </button>
              <button className="secondary-button compact" disabled={!document.hasXml && !document.hasDanfe} onClick={() => onFiles(document)}>
                <FileDown size={15} />
                XML/DANFE
              </button>
              {(document.hasXml || document.hasDanfe) && (
                <span className="badge info">{document.hasDanfe ? "DANFE" : "XML"}</span>
              )}
              {canIssue && (document.status === "REJEITADA" || document.status === "NAO_EMITIDA") && (
                <button className="primary-button compact" disabled={Boolean(busyId)} onClick={() => onRetry(document.venda)}>
                  Revisar e emitir
                </button>
              )}
              {canCancel && document.status === "AUTORIZADA" && (
                <button className="danger-button compact" disabled={Boolean(busyId)} onClick={async () => { setBusyId(document.id); try { await onAction("cancelar-nfce", document); } finally { setBusyId(""); } }}>
                  Cancelar
                </button>
              )}
            </div>
          </article>
        ))}
        {!filtered.length && <p className="empty-state">Nenhuma NFC-e encontrada.</p>}
      </div>
    </Panel>
  );
}

function ReportsModule({ documents, products }: { documents: FiscalDocument[]; products: Product[] }) {
  const lowStock = products.filter((product) => product.estoqueAtual <= product.estoqueMinimo);
  return (
    <div className="module-grid">
      <FilterBar filters={["Data inicial", "Data final", "Operador", "Pagamento", "Status fiscal", "Exportar CSV"]} />
      <div className="chart-grid">
        <Panel title="Faturamento diário" icon={BarChart3}>
          <BarSeries values={[180, 220, 194, 288, 342, 316, 410]} />
        </Panel>
        <Panel title="Cupons autorizados e rejeitados" icon={FileText}>
          <StatusStack documents={documents} />
        </Panel>
        <Panel title="Produtos com estoque baixo" icon={AlertTriangle}>
          <RankList rows={lowStock.map((product) => [product.descricao, `${product.estoqueAtual} un`])} />
        </Panel>
        <Panel title="Vendas por operador" icon={UserCog}>
          <RankList rows={[["Ana Operadora", "R$ 4.820,30"], ["Carlos Gerente", "R$ 3.408,12"], ["Sistema", "R$ 912,00"]]} />
        </Panel>
      </div>
    </div>
  );
}

function ReportsExportModule({ documents, products, sales }: { documents: FiscalDocument[]; products: Product[]; sales: SaleRecord[] }) {
  const [filters, setFilters] = useState({
    startDate: "",
    endDate: "",
    operatorId: "",
    payment: "",
    fiscalStatus: ""
  });
  const operatorOptions = useMemo(() => Array.from(new Set(sales.map((sale) => sale.usuarioId).filter(Boolean))), [sales]);
  const paymentOptions = useMemo(() => Array.from(new Set(sales.map((sale) => sale.formaPagamento))), [sales]);
  const fiscalStatusOptions = useMemo(() => Array.from(new Set([...sales.map((sale) => sale.statusFiscal), ...documents.map((document) => document.status)])), [documents, sales]);
  const filteredSales = useMemo(
    () =>
      sales.filter((sale) => {
        const saleDay = sale.createdAt.slice(0, 10);
        return (
          (!filters.startDate || saleDay >= filters.startDate) &&
          (!filters.endDate || saleDay <= filters.endDate) &&
          (!filters.operatorId || sale.usuarioId === filters.operatorId) &&
          (!filters.payment || sale.formaPagamento === filters.payment) &&
          (!filters.fiscalStatus || sale.statusFiscal === filters.fiscalStatus)
        );
      }),
    [filters, sales]
  );
  const filteredDocuments = useMemo(
    () =>
      documents.filter((document) => {
        const documentDay = document.createdAt?.slice(0, 10) ?? "";
        return (
          (!filters.startDate || !documentDay || documentDay >= filters.startDate) &&
          (!filters.endDate || !documentDay || documentDay <= filters.endDate) &&
          (!filters.payment || document.formaPagamento === filters.payment) &&
          (!filters.fiscalStatus || document.status === filters.fiscalStatus)
        );
      }),
    [documents, filters]
  );
  const lowStock = products.filter((product) => product.estoqueAtual <= product.estoqueMinimo);
  const revenue = filteredSales.reduce((sum, sale) => sum + sale.total, 0);
  const paymentRows = paymentOptions.map((payment) => {
    const total = filteredSales.filter((sale) => sale.formaPagamento === payment).reduce((sum, sale) => sum + sale.total, 0);
    return [payment, formatMoney(total)];
  });
  const productRanking = Array.from(
    filteredSales
      .flatMap((sale) => sale.itens)
      .reduce((map, item) => {
        const current = map.get(item.descricao) ?? { quantity: 0, total: 0 };
        map.set(item.descricao, { quantity: current.quantity + item.quantidade, total: current.total + item.total });
        return map;
      }, new Map<string, { quantity: number; total: number }>())
      .entries()
  )
    .sort((a, b) => b[1].total - a[1].total)
    .slice(0, 6)
    .map(([name, value]) => [name, `${value.quantity} un | ${formatMoney(value.total)}`]);

  return (
    <div className="module-grid">
      <Panel title="Filtros e exportacao" icon={FileDown}>
        <div className="sales-filter-grid">
          <label>
            Data inicial
            <input type="date" value={filters.startDate} onChange={(event) => setFilters((current) => ({ ...current, startDate: event.target.value }))} />
          </label>
          <label>
            Data final
            <input type="date" value={filters.endDate} onChange={(event) => setFilters((current) => ({ ...current, endDate: event.target.value }))} />
          </label>
          <label>
            Operador
            <select value={filters.operatorId} onChange={(event) => setFilters((current) => ({ ...current, operatorId: event.target.value }))}>
              <option value="">Todos</option>
              {operatorOptions.map((operatorId) => (
                <option value={operatorId} key={operatorId}>Operador {operatorId.slice(0, 8)}</option>
              ))}
            </select>
          </label>
          <label>
            Pagamento
            <select value={filters.payment} onChange={(event) => setFilters((current) => ({ ...current, payment: event.target.value }))}>
              <option value="">Todos</option>
              {paymentOptions.map((payment) => (
                <option value={payment} key={payment}>{payment}</option>
              ))}
            </select>
          </label>
          <label>
            Status fiscal
            <select value={filters.fiscalStatus} onChange={(event) => setFilters((current) => ({ ...current, fiscalStatus: event.target.value }))}>
              <option value="">Todos</option>
              {fiscalStatusOptions.map((status) => (
                <option value={status} key={status}>{status}</option>
              ))}
            </select>
          </label>
          <button className="primary-button compact" onClick={() => exportSalesCsv(filteredSales, "coreflow-relatorio-vendas")}>
            <FileDown size={15} />
            Vendas
          </button>
          <button className="secondary-button compact" onClick={() => exportFiscalDocumentsCsv(filteredDocuments, "coreflow-relatorio-nfce")}>
            <FileDown size={15} />
            NFC-e
          </button>
          <button className="secondary-button compact" onClick={() => exportLowStockCsv(lowStock)}>
            <FileDown size={15} />
            Estoque
          </button>
          <button className="secondary-button compact" onClick={() => setFilters({ startDate: "", endDate: "", operatorId: "", payment: "", fiscalStatus: "" })}>
            Limpar
          </button>
        </div>
      </Panel>
      <div className="kpi-grid">
        <Kpi title="Vendas filtradas" value={String(filteredSales.length)} icon={ShoppingCart} />
        <Kpi title="Faturamento filtrado" value={formatMoney(revenue)} icon={WalletCards} />
        <Kpi title="Ticket medio" value={formatMoney(revenue / Math.max(filteredSales.length, 1))} icon={CreditCard} />
        <Kpi title="Cupons filtrados" value={String(filteredDocuments.length)} icon={ReceiptText} />
      </div>
      <div className="chart-grid">
        <Panel title="Faturamento diario" icon={BarChart3}>
          <BarSeries values={[180, 220, 194, 288, 342, 316, 410]} />
        </Panel>
        <Panel title="Cupons autorizados e rejeitados" icon={FileText}>
          <StatusStack documents={filteredDocuments} />
        </Panel>
        <Panel title="Produtos com estoque baixo" icon={AlertTriangle}>
          <RankList rows={lowStock.map((product) => [product.descricao, `${product.estoqueAtual} un`])} />
        </Panel>
        <Panel title="Produtos mais vendidos" icon={Package}>
          <RankList rows={productRanking.length ? productRanking : [["Sem vendas no filtro", "-"]]} />
        </Panel>
        <Panel title="Vendas por pagamento" icon={CreditCard}>
          <RankList rows={paymentRows.length ? paymentRows : [["Sem vendas no filtro", "-"]]} />
        </Panel>
      </div>
    </div>
  );
}

export function FiscalSettingsModule({
  settings,
  apiStatus,
  onSave,
  onSaveToken,
  onSaveReceivedToken,
  canManage
}: {
  settings: FiscalSettings | null;
  apiStatus: FiscalApiStatus | null;
  onSave: (input: {
    ambiente: "homologacao" | "producao";
    serieNfce: string;
    proximoNumeroNfce: number;
  }) => void;
  onSaveToken: (token: string) => Promise<boolean>;
  onSaveReceivedToken: (token: string) => Promise<boolean>;
  canManage: boolean;
}) {
  const [focusToken, setFocusToken] = useState("");
  const [savingToken, setSavingToken] = useState(false);
  const [receivedToken, setReceivedToken] = useState("");
  const [savingReceivedToken, setSavingReceivedToken] = useState(false);
  const [form, setForm] = useState({
    ambiente: settings?.ambiente ?? "homologacao",
    serieNfce: settings?.serieNfce ?? "1",
    proximoNumeroNfce: String(settings?.proximoNumeroNfce ?? 1)
  });

  useEffect(() => {
    setForm((current) => ({
      ...current,
      ambiente: settings?.ambiente ?? "homologacao",
      serieNfce: settings?.serieNfce ?? "1",
      proximoNumeroNfce: String(settings?.proximoNumeroNfce ?? 1)
    }));
  }, [settings]);

  return (
    <div className="fiscal-setup">
      <div className="fiscal-setup-summary" aria-label="Etapas da configuração fiscal">
        <div><strong>Série e numeração</strong><span>{settings ? "Cadastradas" : "Pendentes"}</span></div>
        <div><strong>Conexão Focus</strong><span>{apiStatus?.apiKeyConfigured ? "Token da empresa salvo" : "Token da empresa pendente"}</span></div>
        <div><strong>Certificado e CSC</strong><span>Conferir no painel da Focus</span></div>
      </div>
      <div className="two-column fiscal-setup-columns">
      <Panel title="Emissor NFC-e" icon={ShieldCheck}>
        <form
          className="settings-grid"
          onSubmit={(event) => {
            event.preventDefault();
            if (!canManage) return;
            onSave({
              ambiente: form.ambiente as "homologacao" | "producao",
              serieNfce: form.serieNfce,
              proximoNumeroNfce: Number(form.proximoNumeroNfce)
            });
          }}
        >
          <label>
            Ambiente de emissão
            <select
              value={form.ambiente}
              onChange={(event) =>
                setForm({ ...form, ambiente: event.target.value as "homologacao" | "producao" })
              }
            >
              <option value="homologacao">Homologação</option>
              <option value="producao" disabled>Produção (bloqueada)</option>
            </select>
          </label>
          <label>
            Série da NFC-e
            <input required disabled={!canManage} value={form.serieNfce} onChange={(event) => setForm({ ...form, serieNfce: event.target.value })} />
          </label>
          <label>
            Próximo número da NFC-e
            <input required disabled={!canManage} type="number" min={1} value={form.proximoNumeroNfce} onChange={(event) => setForm({ ...form, proximoNumeroNfce: event.target.value })} />
          </label>
          <p className="fiscal-setup-note">Confirme a série e o próximo número antes de emitir. Uma numeração já usada em outro sistema não deve ser reiniciada aqui.</p>
          <button className="primary-button full" type="submit" disabled={!canManage}>Salvar emissor</button>
        </form>
        {!canManage && <p className="hint">Seu acesso permite consultar, mas não alterar esta configuração.</p>}
      </Panel>
      <Panel title="Integração Focus NFe" icon={KeyRound}>
        <div className="status-list fiscal-setup-status">
          <StatusLine label="Token de homologação" status={apiStatus?.apiKeyConfigured ? "Salvo e oculto" : "Pendente"} tone={apiStatus?.apiKeyConfigured ? "success" : "warning"} />
          <StatusLine label="NF-e recebidas" status={apiStatus?.receivedTokenConfigured ? "Token de produção salvo" : "Token de produção pendente"} tone={apiStatus?.receivedTokenConfigured ? "success" : "warning"} />
          <StatusLine label="Conexão da API" status={apiStatus?.configured ? "Configurada" : "Pendente"} tone={apiStatus?.configured ? "success" : "warning"} />
        </div>
        <form className="settings-grid fiscal-token-form" onSubmit={async (event) => {
          event.preventDefault();
          if (!canManage || !focusToken || savingToken) return;
          setSavingToken(true);
          try {
            if (await onSaveToken(focusToken)) setFocusToken("");
          } finally {
            setSavingToken(false);
          }
        }}>
          <label>
            Token da empresa na Focus (homologação)
            <input type="password" autoComplete="new-password" value={focusToken}
              onChange={(event) => setFocusToken(event.target.value)}
              placeholder={apiStatus?.apiKeyConfigured ? "Configurado. Preencha apenas para substituir." : "Token da empresa no painel Focus"}
              disabled={!canManage || savingToken} />
          </label>
          <button className="secondary-button full" type="submit" disabled={!canManage || !focusToken || savingToken}>
            {savingToken ? "Salvando..." : "Salvar token de homologação"}
          </button>
        </form>
        <form className="settings-grid fiscal-token-form" onSubmit={async (event) => {
          event.preventDefault();
          if (!canManage || !receivedToken || savingReceivedToken) return;
          setSavingReceivedToken(true);
          try {
            if (await onSaveReceivedToken(receivedToken)) setReceivedToken("");
          } finally {
            setSavingReceivedToken(false);
          }
        }}>
          <label>
            Token Focus de produção para NF-e recebidas
            <input type="password" autoComplete="new-password" value={receivedToken}
              onChange={(event) => setReceivedToken(event.target.value)}
              placeholder={apiStatus?.receivedTokenConfigured ? "Configurado. Preencha apenas para substituir." : "Token de produção da empresa na Focus"}
              disabled={!canManage || savingReceivedToken} />
          </label>
          <button className="secondary-button full" type="submit" disabled={!canManage || !receivedToken || savingReceivedToken}>
            {savingReceivedToken ? "Salvando..." : "Salvar token de recebimento"}
          </button>
        </form>
        <p className="fiscal-setup-note">Este token consulta notas recebidas. A emissão de NFC-e em produção continua bloqueada.</p>
        <p className="fiscal-setup-note">O token da Focus é diferente do CSC da SEFAZ. Certificado A1 e CSC/ID são configurados no painel da Focus. O token é guardado criptografado e não será exibido novamente.</p>
        <details className="fiscal-setup-technical"><summary>Detalhes técnicos da conexão</summary><div className="status-list">
          <StatusLine label="Cofre do token" status={apiStatus?.vaultReady ? "Pronto" : "Pendente"} tone={apiStatus?.vaultReady ? "success" : "warning"} />
          <StatusLine label="Provedor" status={apiStatus?.provider ?? "-"} tone="info" />
          <StatusLine label="Host da API" status={apiStatus?.baseUrlHost ?? "-"} tone={apiStatus?.baseUrlConfigured ? "info" : "warning"} />
          <StatusLine label="Configuração atualizada em" status={settings?.updatedAt ?? "-"} tone="muted" />
        </div></details>
      </Panel>
      </div>
    </div>
  );
}

function CompanyProfileModule({
  company,
  onSave,
  canManage
}: {
  company: CompanyContext | null;
  onSave: (input: {
    razaoSocial: string;
    nomeFantasia: string;
    cnpj: string;
    inscricaoEstadual?: string;
    regimeTributario: string;
    uf: string;
    municipio: string;
    endereco?: string;
  }) => void;
  canManage: boolean;
}) {
  const [form, setForm] = useState({
    razaoSocial: company?.razaoSocial ?? "",
    nomeFantasia: company?.nomeFantasia ?? "",
    cnpj: company?.cnpj ?? "",
    inscricaoEstadual: company?.inscricaoEstadual ?? "",
    regimeTributario: company?.regimeTributario ?? "simples_nacional",
    uf: company?.uf ?? "",
    municipio: company?.municipio ?? "",
    endereco: company?.endereco ?? ""
  });

  useEffect(() => {
    setForm({
      razaoSocial: company?.razaoSocial ?? "",
      nomeFantasia: company?.nomeFantasia ?? "",
      cnpj: company?.cnpj ?? "",
      inscricaoEstadual: company?.inscricaoEstadual ?? "",
      regimeTributario: company?.regimeTributario ?? "simples_nacional",
      uf: company?.uf ?? "",
      municipio: company?.municipio ?? "",
      endereco: company?.endereco ?? ""
    });
  }, [company]);

  return (
    <div className="two-column">
      <Panel title="Empresa e multiempresa" icon={Building2}>
        <form
          className="settings-grid"
          onSubmit={(event) => {
            event.preventDefault();
            if (!canManage) return;
            onSave(form);
          }}
        >
          <label>
            Razao social
            <input required disabled={!canManage} value={form.razaoSocial} onChange={(event) => setForm({ ...form, razaoSocial: event.target.value })} />
          </label>
          <label>
            Nome fantasia
            <input disabled={!canManage} value={form.nomeFantasia} onChange={(event) => setForm({ ...form, nomeFantasia: event.target.value })} />
          </label>
          <label>
            CNPJ
            <input required disabled={!canManage} value={form.cnpj} onChange={(event) => setForm({ ...form, cnpj: event.target.value })} />
          </label>
          <label>
            Inscricao Estadual
            <input disabled={!canManage} value={form.inscricaoEstadual} onChange={(event) => setForm({ ...form, inscricaoEstadual: event.target.value })} />
          </label>
          <label>
            Regime tributario
            <select disabled={!canManage} value={form.regimeTributario} onChange={(event) => setForm({ ...form, regimeTributario: event.target.value })}>
              <option value="simples_nacional">Simples Nacional</option>
              <option value="lucro_presumido">Lucro Presumido</option>
              <option value="lucro_real">Lucro Real</option>
              <option value="mei">MEI</option>
            </select>
          </label>
          <label>
            UF
            <input required disabled={!canManage} maxLength={2} value={form.uf} onChange={(event) => setForm({ ...form, uf: event.target.value.toUpperCase() })} />
          </label>
          <label>
            Municipio
            <input required disabled={!canManage} value={form.municipio} onChange={(event) => setForm({ ...form, municipio: event.target.value })} />
          </label>
          <label>
            Endereco completo
            <textarea disabled={!canManage} value={form.endereco} onChange={(event) => setForm({ ...form, endereco: event.target.value })} />
          </label>
          <button className="primary-button full" type="submit" disabled={!canManage}>Salvar empresa</button>
        </form>
        {!canManage && <p className="hint">Seu cargo permite consultar dados da empresa, mas somente admin pode editar.</p>}
        <p className="hint">Todas as tabelas operacionais usam empresa_id e RLS para isolamento por empresa.</p>
      </Panel>

      <Panel title="Status SaaS e dominios" icon={ShieldCheck}>
        <div className="status-list">
          <StatusLine label="Empresa" status={company?.ativo ? "Ativa" : "Inativa"} tone={company?.ativo ? "success" : "danger"} />
          <StatusLine label="Criada em" status={company?.createdAt ?? "-"} tone="muted" />
          <StatusLine label="Perfil atual" status={roleLabels[company?.perfil ?? "visualizador"] ?? "-"} tone="info" />
          <StatusLine label="Plano" status={company?.license?.planoNome ?? "Sem licenca"} tone={company?.license?.operacional ? "success" : "warning"} />
          <StatusLine label="Status da licenca" status={company?.license?.status ?? "-"} tone={company?.license?.operacional ? "success" : "danger"} />
          <StatusLine label="Usuarios" status={`${company?.license?.usuariosAtivos ?? 0}/${company?.license?.limiteUsuarios ?? 0}`} tone="info" />
          <StatusLine label="Produtos" status={`${company?.license?.produtosAtivos ?? 0}/${company?.license?.limiteProdutos ?? 0}`} tone="info" />
        </div>
        <div className="access-list">
          {(company?.domains ?? []).map((domain) => (
            <div className="access-row" key={domain.id}>
              <div>
                <strong>{domain.dominio}</strong>
                <span>{domain.observacao ?? `Criado em ${domain.createdAt}`}</span>
              </div>
              <span className={`badge ${domain.status === "ativo" ? "success" : "warning"}`}>{domain.status}</span>
            </div>
          ))}
          {!company?.domains?.length && <p className="empty-state">Nenhum dominio vinculado ainda. O Core Admin pode criar dominios para esta empresa.</p>}
        </div>
      </Panel>
    </div>
  );
}

function CompanyModule() {
  return (
    <Panel title="Empresa e multiempresa" icon={Building2}>
      <div className="settings-grid">
        {["Razão social", "Nome fantasia", "CNPJ", "Inscrição Estadual", "UF", "Município", "Endereço completo"].map((label) => (
          <label key={label}>
            {label}
            <input placeholder={label} />
          </label>
        ))}
      </div>
      <p className="hint">Todas as tabelas operacionais usam empresa_id e RLS para isolamento por empresa.</p>
    </Panel>
  );
}

function UsersModule({
  users,
  onCreateUser,
  onUpdateUser,
  canManage
}: {
  users: CompanyUserLink[];
  onCreateUser: (input: { email: string; nome?: string; perfil: string; password?: string }) => void;
  onUpdateUser: (input: { usuariosEmpresasId: string; perfil?: string; ativo?: boolean }) => void;
  canManage: boolean;
}) {
  const [form, setForm] = useState({
    email: "",
    nome: "",
    perfil: "operador",
    password: ""
  });

  return (
    <div className="two-column">
      <Panel title="Criar usuário da empresa" icon={UserCog}>
        {canManage ? (
        <form
          className="entity-form"
          onSubmit={(event) => {
            event.preventDefault();
            onCreateUser(form);
            setForm({ email: "", nome: "", perfil: "operador", password: "" });
          }}
        >
          <input required type="email" placeholder="E-mail" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          <input placeholder="Nome" value={form.nome} onChange={(e) => setForm({ ...form, nome: e.target.value })} />
          <select value={form.perfil} onChange={(e) => setForm({ ...form, perfil: e.target.value })}>
            <option value="admin">Admin</option>
            <option value="gerente">Gerente</option>
            <option value="operador">Operador de caixa</option>
            <option value="estoquista">Estoquista</option>
            <option value="visualizador">Visualizador</option>
          </select>
          <input placeholder="Senha inicial opcional" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
          <button className="primary-button full" type="submit">Criar usuário</button>
        </form>
        ) : (
          <p className="hint">Seu cargo permite consultar usuarios, mas nao criar ou alterar acessos.</p>
        )}
      </Panel>

      <Panel title="Usuários e acessos" icon={UserCog}>
        <div className="access-list">
          {users.map((user) => (
            <div className="access-row" key={user.id}>
              <div>
                <strong>{user.userId.slice(0, 8)}</strong>
                <span>Criado em {user.createdAt}</span>
              </div>
              <select
                value={user.perfil}
                disabled={!canManage}
                onChange={(event) => onUpdateUser({ usuariosEmpresasId: user.id, perfil: event.target.value })}
              >
                <option value="admin">Admin</option>
                <option value="gerente">Gerente</option>
                <option value="operador">Operador de caixa</option>
                <option value="estoquista">Estoquista</option>
                <option value="visualizador">Visualizador</option>
              </select>
              <button
                className={user.ativo ? "secondary-button compact" : "primary-button compact"}
                disabled={!canManage}
                onClick={() => onUpdateUser({ usuariosEmpresasId: user.id, ativo: !user.ativo })}
              >
                {user.ativo ? "Desativar" : "Ativar"}
              </button>
            </div>
          ))}
          {!users.length && <p className="empty-state">Nenhum usuário vinculado ainda.</p>}
        </div>
      </Panel>
    </div>
  );
}

function ProductionGeneralSettingsModule({
  settings,
  onSave,
  canManage,
  printSettings,
  onUpdatePrintSettings
}: {
  settings: GeneralSettings | null;
  onSave: (input: Omit<GeneralSettings, "empresaId">) => void;
  canManage: boolean;
  printSettings: ReceiptPrintSettings;
  onUpdatePrintSettings: (settings: ReceiptPrintSettings) => void;
}) {
  const defaults: Omit<GeneralSettings, "empresaId"> = {
    permitirEstoqueNegativo: false,
    casasDecimaisQuantidade: 3,
    impressaoAutomaticaNfce: false,
    reimpressaoDanfeAuditada: true,
    baixaEstoqueAoFinalizar: true,
    cancelamentoEstornaEstoque: true,
    exigirCpfAcimaDe: undefined,
    pdvModoCompacto: false,
    observacao: ""
  };
  const [form, setForm] = useState<Omit<GeneralSettings, "empresaId">>(defaults);
  const [desktopPrinters, setDesktopPrinters] = useState<DesktopPrinter[]>([]);
  const [printerError, setPrinterError] = useState("");

  useEffect(() => {
    if (!window.coreflowDesktop) return;
    let active = true;
    void window.coreflowDesktop.listPrinters().then((printers) => {
      if (active) setDesktopPrinters(printers);
    }).catch((error) => {
      if (active) setPrinterError(error instanceof Error ? error.message : "Impressoras indisponiveis.");
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!settings) {
      setForm(defaults);
      return;
    }

    const { empresaId, ...storedSettings } = settings;
    void empresaId;
    setForm(storedSettings);
  }, [settings]);

  return (
    <div className="two-column">
      <Panel title="Configurações gerais" icon={Settings}>
        <form
          className="entity-form"
          onSubmit={(event) => {
            event.preventDefault();
            onSave(form);
          }}
        >
          <div className="settings-toggle-list">
            <ToggleRow
              label="Permitir estoque negativo"
              description="Mantém bloqueado para operação segura em produção."
              checked={form.permitirEstoqueNegativo}
              disabled={!canManage}
              onChange={(checked) => setForm({ ...form, permitirEstoqueNegativo: checked })}
            />
            <ToggleRow
              label="Reimpressão de DANFE auditada"
              description="Mantém rastreabilidade para documentos fiscais."
              checked={form.reimpressaoDanfeAuditada}
              disabled={!canManage}
              onChange={(checked) => setForm({ ...form, reimpressaoDanfeAuditada: checked })}
            />
            <ToggleRow
              label="Baixar estoque ao finalizar venda"
              description="Evita duplicidade no reenvio da NFC-e."
              checked={form.baixaEstoqueAoFinalizar}
              disabled={!canManage}
              onChange={(checked) => setForm({ ...form, baixaEstoqueAoFinalizar: checked })}
            />
            <ToggleRow
              label="Cancelamento estorna estoque"
              description="Define o comportamento padrão do cancelamento de venda."
              checked={form.cancelamentoEstornaEstoque}
              disabled={!canManage}
              onChange={(checked) => setForm({ ...form, cancelamentoEstornaEstoque: checked })}
            />
            <ToggleRow
              label="PDV em modo compacto"
              description="Otimiza a tela para balcão e dispositivos menores."
              checked={form.pdvModoCompacto}
              disabled={!canManage}
              onChange={(checked) => setForm({ ...form, pdvModoCompacto: checked })}
            />
          </div>

          <label>
            Casas decimais da quantidade
            <input
              type="number"
              min="0"
              max="4"
              value={form.casasDecimaisQuantidade}
              disabled={!canManage}
              onChange={(event) => setForm({ ...form, casasDecimaisQuantidade: Number(event.target.value) })}
            />
          </label>
          <label>
            Exigir CPF acima de
            <input
              type="number"
              min="0"
              step="0.01"
              placeholder="Sem limite obrigatório"
              value={form.exigirCpfAcimaDe ?? ""}
              disabled={!canManage}
              onChange={(event) =>
                setForm({
                  ...form,
                  exigirCpfAcimaDe: event.target.value ? Number(event.target.value) : undefined
                })
              }
            />
          </label>
          <label className="wide-field">
            Observação operacional
            <textarea
              placeholder="Regras internas, política de balcão ou instruções para operadores."
              value={form.observacao ?? ""}
              disabled={!canManage}
              onChange={(event) => setForm({ ...form, observacao: event.target.value })}
            />
          </label>
          <button className="primary-button full" type="submit" disabled={!canManage}>
            Salvar configurações
          </button>
          {!canManage && <p className="hint">Seu cargo permite consultar, mas não alterar configurações gerais.</p>}
        </form>
      </Panel>

      <div className="settings-side">
        <Panel title="Impressora deste caixa" icon={Printer}>
          <div className="entity-form">
            <ToggleRow
              label="Imprimir comprovante após venda"
              description="Neste computador"
              checked={printSettings.automatico}
              disabled={false}
              onChange={(automatico) => onUpdatePrintSettings({ ...printSettings, automatico })}
            />
            <label>
              Largura da bobina
              <select
                value={printSettings.larguraPapel}
                onChange={(event) => onUpdatePrintSettings({ ...printSettings, larguraPapel: Number(event.target.value) as 58 | 80 })}
              >
                <option value={80}>80 mm</option>
                <option value={58}>58 mm</option>
              </select>
            </label>
            {window.coreflowDesktop && (
              <label>
                Impressora
                <select
                  value={printSettings.impressora || (desktopPrinters.find((printer) => printer.name.toLowerCase() === "mp-5100 th")?.name ?? "")}
                  onChange={(event) => onUpdatePrintSettings({ ...printSettings, impressora: event.target.value })}
                >
                  <option value="">Selecione</option>
                  {desktopPrinters.map((printer) => <option key={printer.name} value={printer.name}>{printer.name}</option>)}
                </select>
              </label>
            )}
            <div className="status-list">
              <StatusLine
                label="Impressora"
                status={printerError || (window.coreflowDesktop ? (desktopPrinters.length ? "Disponível" : "Nenhuma encontrada") : "Padrão do sistema")}
                tone={printerError ? "warning" : "info"}
              />
            </div>
          </div>
        </Panel>

        <Panel title="Estado de produção" icon={ShieldCheck}>
          <div className="status-list">
            <StatusLine label="Estoque negativo" status={form.permitirEstoqueNegativo ? "Permitido" : "Bloqueado"} tone={form.permitirEstoqueNegativo ? "warning" : "success"} />
            <StatusLine label="Baixa de estoque" status={form.baixaEstoqueAoFinalizar ? "Na finalização da venda" : "Manual"} tone={form.baixaEstoqueAoFinalizar ? "success" : "warning"} />
            <StatusLine label="Cancelamento" status={form.cancelamentoEstornaEstoque ? "Estorna estoque" : "Sem estorno automático"} tone="info" />
            <StatusLine label="NFC-e" status="Fiscal real via Edge Function" tone="success" />
            <StatusLine label="Última atualização" status={form.updatedAt ?? "Ainda não salva"} tone="info" />
          </div>
        </Panel>
      </div>
    </div>
  );
}

function ToggleRow({
  label,
  description,
  checked,
  disabled,
  onChange
}: {
  label: string;
  description: string;
  checked: boolean;
  disabled: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="toggle-row">
      <span>
        <strong>{label}</strong>
        <small>{description}</small>
      </span>
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(event) => onChange(event.target.checked)} />
    </label>
  );
}

function GeneralSettingsModule() {
  return (
    <Panel title="Configurações gerais" icon={Settings}>
      <div className="status-list">
        <StatusLine label="Permitir estoque negativo" status="Desativado" tone="success" />
        <StatusLine label="Reimpressão de DANFE" status="Com auditoria" tone="info" />
        <StatusLine label="Baixa de estoque" status="Após confirmação da venda" tone="success" />
        <StatusLine label="Reenvio NFC-e" status="Sem duplicar estoque" tone="success" />
      </div>
    </Panel>
  );
}

function Kpi({
  title,
  value,
  icon: Icon,
  trend,
  tone = "info"
}: {
  title: string;
  value: string;
  icon: LucideIcon;
  trend?: string;
  tone?: "info" | "success" | "danger" | "warning" | "neutral";
}) {
  return (
    <article className={`kpi-card ${tone}`}>
      <div>
        <span>{title}</span>
        <strong>{value}</strong>
        {trend && <small>{trend} vs ontem</small>}
      </div>
      <Icon size={23} />
    </article>
  );
}

function Panel({
  title,
  icon: Icon,
  action,
  className,
  children
}: {
  title: string;
  icon: LucideIcon;
  action?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section className={`panel${className ? ` ${className}` : ""}`}>
      <header>
        <div>
          <Icon size={19} />
          <h2>{title}</h2>
        </div>
        {action}
      </header>
      {children}
    </section>
  );
}

function BarSeries({ values }: { values: number[] }) {
  const max = Math.max(...values);
  return (
    <div className="bar-series">
      {values.map((value, index) => (
        <span key={`${value}-${index}`} style={{ height: `${(value / max) * 100}%` }}>
          <small>{value}</small>
        </span>
      ))}
    </div>
  );
}

function StatusStack({ documents }: { documents: FiscalDocument[] }) {
  const statuses: FiscalStatus[] = ["AUTORIZADA", "REJEITADA", "ENVIANDO", "CANCELADA", "CONTINGENCIA", "NAO_EMITIDA"];
  return (
    <div className="status-stack">
      {statuses.map((status) => {
        const count = documents.filter((document) => document.status === status).length;
        return <StatusLine key={status} label={status} status={`${count} registro(s)`} tone={statusTone[status]} />;
      })}
    </div>
  );
}

function PaymentBars() {
  return (
    <div className="payment-bars">
      {[
        ["Pix", 42],
        ["Débito", 24],
        ["Crédito", 21],
        ["Dinheiro", 13]
      ].map(([label, value]) => (
        <div key={label}>
          <span>{label}</span>
          <meter min={0} max={100} value={Number(value)} />
          <strong>{value}%</strong>
        </div>
      ))}
    </div>
  );
}

function RankList({ rows }: { rows: string[][] }) {
  return (
    <div className="rank-list">
      {rows.map(([label, value], index) => (
        <div key={label}>
          <span>{index + 1}</span>
          <strong>{label}</strong>
          <em>{value}</em>
        </div>
      ))}
    </div>
  );
}

function FilterBar({ filters }: { filters: string[] }) {
  return (
    <div className="filter-bar">
      <Filter size={17} />
      {filters.map((filter) => (
        <button key={filter}>{filter}</button>
      ))}
    </div>
  );
}

function ResponsiveTable({ headers, rows }: { headers: string[]; rows: string[][] }) {
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            {headers.map((header) => (
              <th key={header}>{header}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={index}>
              {row.map((cell, cellIndex) => (
                <td data-label={headers[cellIndex]} key={`${cell}-${cellIndex}`}>
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function StatusLine({ label, status, tone }: { label: string; status: string; tone: string }) {
  return (
    <div className="status-line">
      <span>{label}</span>
      <strong className={`badge ${tone}`}>{status}</strong>
    </div>
  );
}

