import { describe, expect, it } from "vitest";
import type { CartItem, Product } from "../types";
import { calculateSaleTotals } from "./saleRules";

const product: Product = {
  id: "produto-a",
  codigo: "A-1",
  codigoBarras: "7890000000000",
  descricao: "Produto de teste",
  categoria: "Teste",
  marca: "CoreFlow",
  precoCusto: 5,
  precoVenda: 10,
  margem: 100,
  estoqueAtual: 20,
  estoqueMinimo: 2,
  unidade: "UN",
  ncm: "00000000",
  cfop: "5102",
  origem: "0",
  csosn: "102",
  aliquotaIcms: 0,
  ativo: true
};

function item(quantidade: number, desconto = 0): CartItem {
  return { product, quantidade, desconto };
}

describe("cálculo da venda", () => {
  it("calcula subtotal, descontos e total", () => {
    expect(calculateSaleTotals([item(3, 2)], 3)).toEqual({
      subtotal: 30,
      itemDiscounts: 2,
      discountTotal: 5,
      total: 25
    });
  });

  it("nunca permite desconto maior que a venda", () => {
    expect(calculateSaleTotals([item(1)], 50).total).toBe(0);
    expect(calculateSaleTotals([item(1)], 50).discountTotal).toBe(10);
  });

  it("neutraliza quantidade e descontos negativos", () => {
    expect(calculateSaleTotals([item(-2, -5)], -10)).toEqual({
      subtotal: 0,
      itemDiscounts: 0,
      discountTotal: 0,
      total: 0
    });
  });
});
