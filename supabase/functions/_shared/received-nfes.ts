export type ReceivedNfe = {
  chave: string;
  emitente: string;
  documentoEmitente: string;
  dataEmissao: string;
  valorTotal: number;
  situacao: string;
  manifestacao: string;
  completa: boolean;
  versao: number;
};

export function normalizeReceivedNfe(input: unknown, recipientCnpj: string): ReceivedNfe | null {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const raw = input as Record<string, unknown>;
  const chave = String(raw.chave_nfe ?? "");
  const destinatario = String(raw.cnpj_destinatario ?? "").replace(/\D/g, "");
  if (!/^\d{44}$/.test(chave) || (destinatario && destinatario !== recipientCnpj)) return null;
  return {
    chave,
    emitente: String(raw.nome_emitente ?? "").slice(0, 200),
    documentoEmitente: String(raw.documento_emitente ?? "").slice(0, 20),
    dataEmissao: String(raw.data_emissao ?? ""),
    valorTotal: Number.isFinite(Number(raw.valor_total)) ? Number(raw.valor_total) : 0,
    situacao: String(raw.situacao ?? ""),
    manifestacao: String(raw.manifestacao_destinatario ?? ""),
    completa: raw.nfe_completa === true || raw.nfe_completa === "true" || raw.nfe_completa === 1 || raw.nfe_completa === "1",
    versao: Number.isSafeInteger(Number(raw.versao)) ? Number(raw.versao) : 0
  };
}

export function assertReceivedNfeImportable(note: ReceivedNfe | null, chave: string) {
  if (!note || note.chave !== chave) throw new Error("NF-e não encontrada para esta empresa na Focus.");
  if (note.situacao !== "autorizada") throw new Error("Somente NF-e autorizada pode dar entrada no estoque.");
  if (["desconhecimento", "nao_realizada"].includes(note.manifestacao)) {
    throw new Error("Esta NF-e foi marcada como desconhecida ou operação não realizada.");
  }
  if (!note.completa) throw new Error("A Focus possui apenas o resumo da nota. Peça o XML ao fornecedor ou ao contador.");
}
