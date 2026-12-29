import { describe, expect, it } from "vitest";
import { assertPfxUpload, certificateSha256, openFiscalPassword, sealFiscalPassword } from "./fiscal-secrets.ts";

describe("certificate upload safeguards", () => {
  it("requires an A1 extension, DER header and bounded size", () => {
    const sample = new Uint8Array(128);
    sample[0] = 0x30;
    expect(() => assertPfxUpload("test.pfx", sample)).not.toThrow();
    expect(() => assertPfxUpload("test.p12", sample)).not.toThrow();
    expect(() => assertPfxUpload("test.pdf", sample)).toThrow();
    expect(() => assertPfxUpload("test.pfx", new Uint8Array([0x30]))).toThrow();
    sample[0] = 0x31;
    expect(() => assertPfxUpload("test.pfx", sample)).toThrow();
  });
  it("seals the password with a fresh nonce and company binding", async () => {
    const key = btoa(String.fromCharCode(...new Uint8Array(32).fill(42)));
    const first = await sealFiscalPassword("test-password", "company-a", key);
    const second = await sealFiscalPassword("test-password", "company-a", key);
    expect(first).not.toBe(second);
    expect(first).not.toContain("test-password");
    expect(await openFiscalPassword(first, "company-a", key)).toBe("test-password");
    await expect(openFiscalPassword(first, "company-b", key)).rejects.toThrow();
    const [, iv, cipher] = first.split(":");
    const cryptoKey = await crypto.subtle.importKey("raw", new Uint8Array(32).fill(42), "AES-GCM", false, ["decrypt"]);
    const decode = (value: string) => Uint8Array.from(atob(value), (character) => character.charCodeAt(0));
    const clear = await crypto.subtle.decrypt({ name: "AES-GCM", iv: decode(iv), additionalData: new TextEncoder().encode("company-a") }, cryptoKey, decode(cipher));
    expect(new TextDecoder().decode(clear)).toBe("test-password");
    await expect(crypto.subtle.decrypt({ name: "AES-GCM", iv: decode(iv), additionalData: new TextEncoder().encode("company-b") }, cryptoKey, decode(cipher))).rejects.toThrow();
    await expect(sealFiscalPassword("x", "company-a", btoa("short"))).rejects.toThrow();
  });
  it("calculates a stable fingerprint without returning the certificate", async () => {
    expect(await certificateSha256(new Uint8Array([1, 2, 3]))).toHaveLength(64);
  });
});
