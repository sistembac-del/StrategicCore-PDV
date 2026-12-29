const fs = require("node:fs");
const path = require("node:path");
const { spawn } = require("node:child_process");
const readline = require("node:readline");

const script = fs.readFileSync(path.join(__dirname, "raw-print.ps1"), "utf8");
const command = Buffer.from(script, "utf16le").toString("base64");
let worker = null;
let nextId = 0;

function startWorker() {
  const child = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-EncodedCommand", command], {
    windowsHide: true,
    stdio: ["pipe", "pipe", "pipe"]
  });
  let resolveReady;
  let rejectReady;
  const ready = new Promise((resolve, reject) => { resolveReady = resolve; rejectReady = reject; });
  const state = { child, ready, pending: new Map(), started: false, failed: false, errorText: "", fail: null };
  worker = state;

  function fail(error) {
    if (state.failed) return;
    state.failed = true;
    clearTimeout(startupTimer);
    if (worker === state) worker = null;
    if (!state.started) rejectReady(error);
    for (const request of state.pending.values()) {
      clearTimeout(request.timer);
      request.reject(error);
    }
    state.pending.clear();
    if (!child.killed) child.kill();
  }
  state.fail = fail;

  const startupTimer = setTimeout(() => fail(new Error("O servico de impressao demorou para iniciar.")), 15000);
  const output = readline.createInterface({ input: child.stdout });
  output.on("line", (line) => {
    let message;
    try { message = JSON.parse(line); } catch { return; }
    if (message.type === "ready") {
      if (!state.started) {
        state.started = true;
        clearTimeout(startupTimer);
        resolveReady(state);
      }
      return;
    }
    if (message.type === "error") {
      fail(new Error(message.error || "Falha ao iniciar o servico de impressao."));
      return;
    }
    const request = state.pending.get(message.id);
    if (!request) return;
    state.pending.delete(message.id);
    clearTimeout(request.timer);
    if (message.ok) request.resolve();
    else request.reject(new Error(message.error || "Falha ao enviar o comprovante para a impressora."));
  });
  child.stderr.on("data", (chunk) => { state.errorText = (state.errorText + chunk.toString()).slice(-1000); });
  child.on("error", fail);
  child.on("close", () => fail(new Error(state.errorText.trim() || "O servico de impressao foi encerrado.")));
  return state;
}

async function warmRawPrinter() {
  if (process.platform !== "win32") throw new Error("Impressao direta disponivel apenas no Windows.");
  return (worker || startWorker()).ready;
}

async function sendRawPrint(printerName, data) {
  if (typeof printerName !== "string" || !printerName || !Buffer.isBuffer(data) || !data.length) {
    throw new Error("Trabalho de impressao invalido.");
  }
  const state = await warmRawPrinter();
  if (worker !== state || state.failed) throw new Error("Servico de impressao indisponivel.");
  return new Promise((resolve, reject) => {
    const id = ++nextId;
    const timer = setTimeout(() => state.fail(new Error("A impressora demorou demais para responder.")), 30000);
    state.pending.set(id, { resolve, reject, timer });
    state.child.stdin.write(`${JSON.stringify({ id, printerName, bytes: data.toString("base64") })}\n`, (error) => {
      if (error) state.fail(error);
    });
  });
}

function stopRawPrinter() {
  if (!worker) return;
  worker.child.stdin.end();
}

module.exports = { sendRawPrint, stopRawPrinter, warmRawPrinter };
