import { describe, expect, it } from "vitest";
import { fiscalOutputForm, fiscalOutputFromRule, fiscalOutputIssues, needsFederalCalculation } from "./fiscalOutput";
import type { Product } from "../types";

const product = {
  id: "p", codigo: "1", codigoBarras: "", descricao: "Produto", categoria: "", marca: "",
  precoCusto: 1, precoVenda: 2, margem: 100, estoqueAtual: 1, estoqueMinimo: 0, unidade: "UN",
  ncm: "61091000", cest: "", cfop: "5102", origem: "0", csosn: "102", cst: "",
  pisSituacaoTributaria: "49", cofinsSituacaoTributaria: "49", ativo: true
} satisfies Product;

describe("tributação de saída", () => {
  it("identifica dados mínimos ainda ausentes sem inferir tributação", () => {
    const form = fiscalOutputForm({ ...product, pisSituacaoTributaria: "" });
    expect(fiscalOutputIssues(form)).toContain("CST do PIS com 2 dígitos");
    expect(form.pisSituacaoTributaria).toBe("");
  });

  it("impede CST e CSOSN simultâneos e alíquotas inválidas", () => {
    const form = { ...fiscalOutputForm(product), cst: "00", pisAliquotaPorcentual: "101" };
    expect(fiscalOutputIssues(form)).toContain("CST do ICMS ou CSOSN, apenas um deles");
    expect(fiscalOutputIssues(form)).toContain("Alíquota PIS entre 0 e 100%");
  });

  it("marca códigos tributados como dependentes do cálculo fiscal", () => {
    expect(fiscalOutputIssues(fiscalOutputForm(product))).toEqual([]);
    expect(needsFederalCalculation({ ...fiscalOutputForm(product), pisSituacaoTributaria: "01" })).toBe(true);
  });

  it("preenche códigos de uma regra sem copiar imposto da compra ou alterar CEST e observação", () => {
    const input = { ...product, cfop: "", csosn: "", cst: "00", aliquotaIcms: 18,
      pisSituacaoTributaria: "01", pisAliquotaPorcentual: 1.65,
      cofinsSituacaoTributaria: "01", cofinsAliquotaPorcentual: 7.6,
      cest: "1234567", fiscalSaidaObservacao: "Revisar com a contabilidade" };
    const suggestion = fiscalOutputFromRule(input, {
      ncm: "61091000", cfop: "5102", origem: "0", csosn: "102", pis_cst: "49", cofins_cst: "49"
    });
    expect(suggestion.issues).toEqual([]);
    expect(suggestion.form).toMatchObject({ cfop: "5102", cst: "", csosn: "102", cest: "1234567",
      aliquotaIcms: "", pisAliquotaPorcentual: "", cofinsAliquotaPorcentual: "",
      fiscalSaidaObservacao: "Revisar com a contabilidade" });
    expect(input.aliquotaIcms).toBe(18);
  });

  it("bloqueia NCM diferente e códigos fiscais incompletos", () => {
    expect(fiscalOutputFromRule(product, { ncm: "61121200", cfop: "5102" }).form).toBeNull();
    const incomplete = fiscalOutputFromRule(product, { ncm: "61091000", cfop: "5102" });
    expect(incomplete.issues).toContain("CST do PIS com 2 dígitos");
    expect(incomplete.issues).toContain("CST do ICMS ou CSOSN, apenas um deles");
  });

  it("preserva alíquotas somente se a operação e a situação tributária não mudarem", () => {
    const same = fiscalOutputFromRule({ ...product, pisAliquotaPorcentual: 0 }, {
      ncm: "61091000", cfop: "5102", origem: "0", csosn: "102", pis_cst: "49", cofins_cst: "49"
    });
    expect(same.form?.pisAliquotaPorcentual).toBe("0");
    const changedOperation = fiscalOutputFromRule({ ...product, cfop: "5405", aliquotaIcms: 1,
      pisAliquotaPorcentual: 0, cofinsAliquotaPorcentual: 0 }, {
      ncm: "61091000", cfop: "5102", origem: "0", csosn: "102", pis_cst: "49", cofins_cst: "49"
    });
    expect(changedOperation.form?.aliquotaIcms).toBe("");
    expect(changedOperation.form?.pisAliquotaPorcentual).toBe("");
    expect(changedOperation.form?.cofinsAliquotaPorcentual).toBe("");
  });
});
