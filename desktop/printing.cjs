const APP_ORIGIN = "https://coreflow-pdv.pages.dev";

function isTrustedAppUrl(value) {
  try {
    return new URL(value).origin === APP_ORIGIN;
  } catch {
    return false;
  }
}

function selectPrinter(printers, requestedName = "") {
  const name = requestedName || "MP-5100 TH";
  const printer = printers.find((item) => item.name.toLocaleLowerCase() === name.toLocaleLowerCase());
  if (!printer) {
    throw new Error(`Impressora '${name}' nao encontrada. Confira a conexao em Configuracoes Gerais.`);
  }
  return printer;
}

module.exports = { APP_ORIGIN, isTrustedAppUrl, selectPrinter };
