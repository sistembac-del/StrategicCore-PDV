const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { isTrustedAppUrl, selectPrinter } = require("./printing.cjs");
const { buildReceiptDocument, getReceiptPageSize } = require("./receipt-document.cjs");

describe("desktop receipt printing", () => {
  it("accepts only the CoreFlow origin", () => {
    assert.equal(isTrustedAppUrl("https://coreflow-pdv.pages.dev/"), true);
    assert.equal(isTrustedAppUrl("https://coreflow-pdv.pages.dev/gerais"), true);
    assert.equal(isTrustedAppUrl("https://coreflow-pdv.pages.dev.attacker.example/"), false);
    assert.equal(isTrustedAppUrl("http://coreflow-pdv.pages.dev/"), false);
    assert.equal(isTrustedAppUrl("file:///index.html"), false);
  });

  it("selects the MP-5100 TH unless another installed printer was chosen", () => {
    const printers = [{ name: "MP-5100 TH" }, { name: "Office Printer" }];
    assert.equal(selectPrinter(printers).name, "MP-5100 TH");
    assert.equal(selectPrinter(printers, "Office Printer").name, "Office Printer");
    assert.throws(() => selectPrinter(printers, "Missing"), /nao encontrada/);
    assert.throws(() => selectPrinter([]), /nao encontrada/);
  });
});

describe("isolated receipt document", () => {
  it("uses the selected roll width and a single measured page", () => {
    const html = buildReceiptDocument('<div class="receipt-print-area">Venda teste</div>', 80);
    assert.match(html, /receipt-paper-80/);
    assert.match(html, /default-src 'none'/);
    assert.deepEqual(getReceiptPageSize(300, 80), { width: 80000, height: 92000 });
    assert.deepEqual(getReceiptPageSize(50, 58), { width: 58000, height: 80000 });
  });

  it("rejects missing receipt and impossible page sizes", () => {
    assert.throws(() => buildReceiptDocument("<div>missing</div>", 80), /Comprovante invalido/);
    assert.throws(() => getReceiptPageSize(10000, 80), /longo demais/);
  });
});
