export type DesktopPrinter = { name: string; isDefault: boolean };

declare global {
  interface Window {
    coreflowDesktop?: {
      listPrinters: () => Promise<DesktopPrinter[]>;
      printReceipt: (printerName: string) => Promise<void>;
    };
  }
}

export function printReceipt(printerName: string): Promise<void> {
  if (window.coreflowDesktop) return window.coreflowDesktop.printReceipt(printerName);
  window.print();
  return Promise.resolve();
}
