const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { isTrustedAppUrl, selectPrinter } = require("./printing.cjs");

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
