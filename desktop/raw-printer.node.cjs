const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { warmRawPrinter, sendRawPrint, stopRawPrinter } = require("./raw-printer.cjs");

describe("persistent Windows print helper", () => {
  it("handles consecutive jobs without restarting", { skip: process.platform !== "win32", timeout: 20000 }, async () => {
    try {
      await warmRawPrinter();
      const fakePrinter = "CoreFlow-Printer-Inexistente-TESTE";
      await assert.rejects(sendRawPrint(fakePrinter, Buffer.from("TESTE")), /impressora|printer/i);
      await assert.rejects(sendRawPrint(fakePrinter, Buffer.from("TESTE")), /impressora|printer/i);
    } finally {
      stopRawPrinter();
    }
  });
});
