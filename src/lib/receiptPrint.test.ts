import { describe, expect, it } from "vitest";
import { readReceiptPrintSettings, saveReceiptPrintSettings } from "./receiptPrint";

describe("receipt print settings", () => {
  it("keeps automatic printing disabled by default", () => {
    expect(readReceiptPrintSettings("company-1", { getItem: () => null })).toEqual({ automatico: false, larguraPapel: 80, impressora: "" });
  });

  it("stores settings separately for each company on a terminal", () => {
    const values = new Map<string, string>();
    const storage = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => { values.set(key, value); }
    };
    expect(saveReceiptPrintSettings("company-1", { automatico: true, larguraPapel: 58, impressora: "MP-5100 TH" }, storage)).toBe(true);
    expect(readReceiptPrintSettings("company-1", storage)).toEqual({ automatico: true, larguraPapel: 58, impressora: "MP-5100 TH" });
    expect(readReceiptPrintSettings("company-2", storage)).toEqual({ automatico: false, larguraPapel: 80, impressora: "" });
  });

  it("ignores invalid stored values", () => {
    expect(readReceiptPrintSettings("company-1", { getItem: () => '{"automatico":"yes","larguraPapel":123}' }))
      .toEqual({ automatico: false, larguraPapel: 80, impressora: "" });
    expect(readReceiptPrintSettings("company-1", { getItem: () => "invalid" }))
      .toEqual({ automatico: false, larguraPapel: 80, impressora: "" });
  });
});
