const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const { chromium } = require("playwright");

(async () => {
  const browser = await chromium.launch({ headless: true, channel: process.env.PLAYWRIGHT_CHANNEL || undefined });
  const output = path.join(__dirname, "../output/fiscal/correcao-qa-2026-09-30");
  await fs.mkdir(output, { recursive: true });
  try {
    for (const width of [1366, 375]) {
      const page = await browser.newPage({ viewport: { width, height: 900 } });
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await page.goto(`${process.env.PREVIEW_URL || "http://127.0.0.1:5179"}/tests/fixtures/fiscal-preview.html`);
      await page.getByRole("button", { name: /Venda TESTE002/ }).click();
      await page.getByRole("button", { name: "Corrigir dados fiscais" }).click();
      const dialog = page.getByRole("dialog", { name: /Corrigir dados fiscais de Camiseta/ });
      await dialog.getByLabel("NCM", { exact: true }).fill("61091000");
      await dialog.getByLabel("CFOP de saída", { exact: true }).fill("5102");
      await dialog.getByLabel("Origem da mercadoria").selectOption("0");
      await dialog.getByLabel("CSOSN", { exact: true }).selectOption("102");
      await dialog.getByLabel("Unidade comercial fiscal").fill("UN");
      await dialog.getByLabel("CST PIS").fill("49");
      await dialog.getByLabel("CST COFINS").fill("49");
      await dialog.getByLabel("Justificativa da correção").fill("Revisão fiscal de teste pela contabilidade.");
      await page.screenshot({ path: path.join(output, `${width}-modal.png`) });
      await dialog.getByRole("button", { name: "Salvar correção fiscal" }).click();
      await dialog.waitFor({ state: "detached" });
      assert.equal(await page.getByLabel("Correções simuladas").textContent(), "1");
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, `${width}px sem overflow horizontal`);
      assert.deepEqual(errors, []);
      await page.screenshot({ path: path.join(output, `${width}.png`), fullPage: true });
      await page.close();
    }
    process.stdout.write("Correção fiscal: desktop/mobile OK\n");
  } finally { await browser.close(); }
})().catch((error) => { process.stderr.write(`${error.stack}\n`); process.exitCode = 1; });
