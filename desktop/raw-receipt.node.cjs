const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { formatRawReceipt } = require("./raw-receipt.cjs");

const receipt = {
  paperWidth: 80,
  header: ["CONEXOES PERFUMARIA E COSMETICOS", "CNPJ 36034870000129"],
  title: "Comprovante de venda",
  meta: ["Venda: FAAC3789", "Data: 28/12/2026, 18:27:05", "Status: Comprovante nao fiscal"],
  items: [{
    code: "001 138508",
    name: "OCULOS DE SOL WZ DEGRADE MARROM",
    quantity: "1 UN x R$ 199,98",
    total: "R$ 199,98",
    discount: ""
  }],
  totals: [{ label: "Valor total", value: "R$ 199,98" }],
  payment: { label: "Pagamento: Pix", value: "R$ 199,98" },
  warning: "Comprovante nao fiscal. Nao substitui a NFC-e autorizada pela SEFAZ.",
  footer: "CoreFlow PDV"
};

describe("raw thermal receipt", () => {
  it("prints every section without page truncation", () => {
    const lines = formatRawReceipt(receipt).toString("ascii").split("\r\n");
    assert.ok(lines.some((line) => line.includes("FAAC3789")));
    assert.ok(lines.some((line) => line.includes("OCULOS DE SOL")));
    assert.ok(lines.some((line) => line.includes("Pagamento: Pix")));
    assert.ok(lines.some((line) => line.includes("CoreFlow PDV")));
    assert.ok(lines.every((line) => line.length <= 40));
    assert.match(formatRawReceipt(receipt).toString("ascii"), /CoreFlow PDV(?:\r\n){12}$/);
  });

  it("fits 58 mm and strips unsupported control characters", () => {
    const lines = formatRawReceipt({ ...receipt, paperWidth: 58, header: ["Conexões\u001b[0m"] })
      .toString("ascii").split("\r\n");
    assert.ok(lines.every((line) => line.length <= 30));
    assert.ok(lines.some((line) => line.includes("Conexoes")));
    assert.ok(!lines.join("").includes("\u001b"));
  });
});
