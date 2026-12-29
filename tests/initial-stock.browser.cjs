const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const { chromium } = require("playwright");

(async () => {
  const browser = await chromium.launch({ headless: true, channel: process.env.PLAYWRIGHT_CHANNEL || undefined });
  const output = path.join(__dirname, "../output/stock-qa-2026-09-30");
  await fs.mkdir(output, { recursive: true });
  try {
    for (const width of [1366, 375]) {
      const page = await browser.newPage({ viewport: { width, height: 900 } });
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await page.goto(`${process.env.PREVIEW_URL || "http://127.0.0.1:5179"}/tests/fixtures/initial-stock-preview.html`);
      await page.getByRole("button", { name: "Novo produto" }).click();
      const dialog = page.getByRole("dialog", { name: "Novo produto" });
      await dialog.getByLabel("Saldo inicial").fill("12.5");
      await dialog.getByPlaceholder("Código interno").fill(`TEST-${width}`);
      await dialog.getByPlaceholder("Descrição").fill("Produto de teste");
      await dialog.getByPlaceholder("Venda").fill("25");
      assert.equal(await dialog.getByLabel("Saldo inicial").isVisible(), true);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, `${width}px sem overflow horizontal`);
      await page.screenshot({ path: path.join(output, `${width}.png`), fullPage: true });
      await dialog.getByRole("button", { name: "Cadastrar produto" }).click();
      await page.getByLabel("Tentativas simuladas").getByText("1").waitFor();
      assert.equal(await dialog.isVisible(), true, "Falha nao fecha o cadastro");
      assert.equal(await dialog.getByLabel("Saldo inicial").inputValue(), "12.5", "Falha preserva o saldo digitado");
      await dialog.getByRole("button", { name: "Cadastrar produto" }).click();
      await dialog.waitFor({ state: "hidden" });
      assert.equal(await page.getByLabel("Saldo salvo").textContent(), "12.5");
      assert.deepEqual(errors, []);
      await page.close();
    }
    process.stdout.write("Saldo inicial: cadastro, falha e sucesso OK em desktop/mobile\n");
  } finally { await browser.close(); }
})().catch((error) => { process.stderr.write(`${error.stack}\n`); process.exitCode = 1; });
