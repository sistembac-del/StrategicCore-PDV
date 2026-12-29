export type ReceiptPrintSettings = {
  automatico: boolean;
  larguraPapel: 58 | 80;
  impressora: string;
};

export const defaultReceiptPrintSettings: ReceiptPrintSettings = {
  automatico: false,
  larguraPapel: 80,
  impressora: ""
};

function settingsKey(empresaId: string) {
  return `coreflow:receipt-print:${empresaId}`;
}

export function readReceiptPrintSettings(empresaId: string, storage?: Pick<Storage, "getItem">): ReceiptPrintSettings {
  try {
    const saved = JSON.parse((storage ?? globalThis.localStorage).getItem(settingsKey(empresaId)) ?? "null");
    return {
      automatico: saved?.automatico === true,
      larguraPapel: saved?.larguraPapel === 58 ? 58 : 80,
      impressora: typeof saved?.impressora === "string" ? saved.impressora : ""
    };
  } catch {
    return { ...defaultReceiptPrintSettings };
  }
}

export function saveReceiptPrintSettings(
  empresaId: string,
  settings: ReceiptPrintSettings,
  storage?: Pick<Storage, "setItem">
): boolean {
  try {
    (storage ?? globalThis.localStorage).setItem(settingsKey(empresaId), JSON.stringify(settings));
    return true;
  } catch {
    return false;
  }
}
