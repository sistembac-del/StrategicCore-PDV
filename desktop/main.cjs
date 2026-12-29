const path = require("node:path");
const { app, BrowserWindow, ipcMain, shell } = require("electron");
const { APP_ORIGIN, isTrustedAppUrl, selectPrinter } = require("./printing.cjs");
const { buildReceiptDocument, getReceiptPageSize } = require("./receipt-document.cjs");

const APP_URL = `${APP_ORIGIN}/`;
let mainWindow;

function allowExternal(url) {
  try {
    const target = new URL(url);
    if (target.protocol === "https:" || target.protocol === "mailto:") {
      void shell.openExternal(url);
    }
  } catch {
    // Ignore malformed navigation targets.
  }
}

function trustedSender(event) {
  return Boolean(
    mainWindow &&
    event.sender === mainWindow.webContents &&
    event.senderFrame === mainWindow.webContents.mainFrame &&
    isTrustedAppUrl(event.senderFrame.url)
  );
}

function printSilently(contents, printerName, pageSize) {
  return new Promise((resolve, reject) => {
    contents.print({
      silent: true,
      deviceName: printerName,
      pageSize,
      margins: { marginType: "none" },
      printBackground: false
    }, (success, failureReason) => {
      if (success) resolve();
      else reject(new Error(failureReason || "A impressao falhou."));
    });
  });
}

async function printReceipt(contents, printerName) {
  const snapshot = await contents.executeJavaScript(`(() => {
    const receipt = document.querySelector('.receipt-modal-backdrop .receipt-print-area');
    if (!receipt) throw new Error('Abra o comprovante antes de imprimir.');
    return {
      markup: receipt.outerHTML,
      paperWidth: receipt.closest('.receipt-paper-58') ? 58 : 80
    };
  })()`);
  const html = buildReceiptDocument(snapshot.markup, snapshot.paperWidth);
  const printWindow = new BrowserWindow({
    show: false,
    width: 400,
    height: 600,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true }
  });
  printWindow.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  printWindow.webContents.on("will-navigate", (event) => event.preventDefault());
  try {
    await printWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
    const height = await printWindow.webContents.executeJavaScript(
      "Math.ceil(document.querySelector('.receipt-print-area').getBoundingClientRect().height)"
    );
    await printSilently(printWindow.webContents, printerName, getReceiptPageSize(height, snapshot.paperWidth));
  } finally {
    if (!printWindow.isDestroyed()) printWindow.destroy();
  }
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1320,
    height: 860,
    minWidth: 900,
    minHeight: 600,
    title: "CoreFlow PDV",
    show: false,
    backgroundColor: "#06152b",
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    allowExternal(url);
    return { action: "deny" };
  });
  mainWindow.webContents.on("will-navigate", (event, url) => {
    if (!isTrustedAppUrl(url)) {
      event.preventDefault();
      allowExternal(url);
    }
  });
  mainWindow.webContents.on("will-attach-webview", (event) => event.preventDefault());
  mainWindow.once("ready-to-show", () => mainWindow.show());
  void mainWindow.loadURL(APP_URL);
}

app.whenReady().then(() => {
  ipcMain.handle("receipt:list-printers", async (event) => {
    if (!trustedSender(event)) throw new Error("Origem nao autorizada.");
    const printers = await event.sender.getPrintersAsync();
    return printers.map(({ name, isDefault }) => ({ name, isDefault }));
  });

  ipcMain.handle("receipt:print", async (event, requestedName) => {
    if (!trustedSender(event)) throw new Error("Origem nao autorizada.");
    if (typeof requestedName !== "string" || requestedName.length > 200) {
      throw new Error("Impressora invalida.");
    }
    const printers = await event.sender.getPrintersAsync();
    const printer = selectPrinter(printers, requestedName);
    await printReceipt(event.sender, printer.name);
  });

  createWindow();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
