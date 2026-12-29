const fs = require("node:fs");
const path = require("node:path");
const { spawn } = require("node:child_process");

const script = fs.readFileSync(path.join(__dirname, "raw-print.ps1"), "utf8");
const command = Buffer.from(script, "utf16le").toString("base64");

function sendRawPrint(printerName, data) {
  if (process.platform !== "win32") return Promise.reject(new Error("Impressao direta disponivel apenas no Windows."));
  if (typeof printerName !== "string" || !printerName || !Buffer.isBuffer(data) || !data.length) {
    return Promise.reject(new Error("Trabalho de impressao invalido."));
  }
  return new Promise((resolve, reject) => {
    const child = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-EncodedCommand", command], {
      windowsHide: true,
      stdio: ["pipe", "pipe", "pipe"]
    });
    let errorText = "";
    let finished = false;
    const finish = (error) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      if (error) reject(error);
      else resolve();
    };
    const timer = setTimeout(() => {
      child.kill();
      finish(new Error("A impressora demorou demais para responder."));
    }, 30000);
    child.stderr.on("data", (chunk) => { errorText = (errorText + chunk.toString()).slice(-2000); });
    child.on("error", (error) => finish(error));
    child.on("close", (code) => finish(code === 0 ? null : new Error(errorText.trim() || "Falha ao enviar o comprovante para a impressora.")));
    child.stdin.on("error", (error) => finish(error));
    child.stdin.end(JSON.stringify({ printerName, bytes: data.toString("base64") }));
  });
}

module.exports = { sendRawPrint };
