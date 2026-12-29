import { describe, expect, it } from "vitest";
import { assertReceivedNfeImportable, normalizeReceivedNfe } from "./received-nfes.ts";

const raw = {
  chave_nfe: "1".repeat(44), cnpj_destinatario: "12345678000123",
  nome_emitente: "Fornecedor", valor_total: "99.90", data_emissao: "2026-12-28T10:00:00-03:00",
  situacao: "autorizada", nfe_completa: true, versao: 7
};

describe("NF-e recebidas na Focus", () => {
  it("aceita apenas notas do CNPJ consultado", () => {
    expect(normalizeReceivedNfe(raw, "12345678000123")?.valorTotal).toBe(99.9);
    expect(normalizeReceivedNfe(raw, "99999999000199")).toBeNull();
    expect(normalizeReceivedNfe(null, "12345678000123")).toBeNull();
  });

  it("bloqueia notas sem XML completo ou autorizacao", () => {
    const note = normalizeReceivedNfe(raw, "12345678000123")!;
    expect(() => assertReceivedNfeImportable(note, note.chave)).not.toThrow();
    expect(() => assertReceivedNfeImportable({ ...note, completa: false }, note.chave)).toThrow("apenas o resumo");
    expect(() => assertReceivedNfeImportable({ ...note, situacao: "cancelada" }, note.chave)).toThrow("autorizada");
    expect(() => assertReceivedNfeImportable({ ...note, manifestacao: "desconhecimento" }, note.chave)).toThrow("desconhecida");
    expect(() => assertReceivedNfeImportable(note, "2".repeat(44))).toThrow("não encontrada");
  });
});
