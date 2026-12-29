const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("coreflowDesktop", {
  listPrinters: () => ipcRenderer.invoke("receipt:list-printers"),
  printReceipt: (printerName) => ipcRenderer.invoke("receipt:print", printerName)
});
