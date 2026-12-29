import { describe, expect, it } from "vitest";
import { productEditPayload, type ProductEditInput } from "./coreflowRepository";

const edit: ProductEditInput = {
  empresaId: "empresa-a",
  productId: "produto-a",
  codigo: " 138508 ",
  codigoBarras: " 7909141103577 ",
  descricao: " Oculos de sol ",
  categoria: " Acessorios ",
  marca: " Marca ",
  precoCusto: 0,
  precoVenda: 199.98,
  estoqueMinimo: 1,
  unidade: " un "
};

describe("productEditPayload", () => {
  it("normalizes catalog fields without touching stock or fiscal values", () => {
    expect(productEditPayload(edit)).toEqual({
      codigo: "138508",
      codigo_barras: "7909141103577",
      descricao: "Oculos de sol",
      categoria: "Acessorios",
      marca: "Marca",
      preco_custo: 0,
      preco_venda: 199.98,
      estoque_minimo: 1,
      unidade: "UN"
    });
    expect(productEditPayload(edit)).not.toHaveProperty("estoque_atual");
    expect(productEditPayload(edit)).not.toHaveProperty("ncm");
    expect(productEditPayload(edit)).not.toHaveProperty("cfop");
  });
});
