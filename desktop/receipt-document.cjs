const fs = require("node:fs");
const path = require("node:path");

const receiptCss = fs.readFileSync(path.join(__dirname, "receipt.css"), "utf8");

function buildReceiptDocument(markup, paperWidth) {
  if (![58, 80].includes(paperWidth)) throw new Error("Largura de papel invalida.");
  if (typeof markup !== "string" || !markup.includes('class="receipt-print-area"') || markup.length > 200_000) {
    throw new Error("Comprovante invalido para impressao.");
  }
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; form-action 'none'"><style>${receiptCss}</style></head><body class="receipt-paper-${paperWidth}">${markup}</body></html>`;
}

function getReceiptPageSize(heightCssPx, paperWidth) {
  if (![58, 80].includes(paperWidth) || !Number.isFinite(heightCssPx) || heightCssPx <= 0) {
    throw new Error("Dimensoes de impressao invalidas.");
  }
  const heightMm = Math.max(80, Math.ceil(heightCssPx * 25.4 / 96) + 12);
  if (heightMm > 2000) throw new Error("Comprovante longo demais para uma pagina de impressao.");
  return { width: paperWidth * 1000, height: heightMm * 1000 };
}

module.exports = { buildReceiptDocument, getReceiptPageSize };
