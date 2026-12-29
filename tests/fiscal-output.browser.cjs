const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const { chromium } = require("playwright");

(async () => {
  const browser = await chromium.launch({ headless: true, channel: process.env.PLAYWRIGHT_CHANNEL || undefined });
  const output = path.join(__dirname, "../output/fiscal/saida-qa-2026-09-30");
  await fs.mkdir(output, { recursive: true });
  try {
    for (const width of [1366, 375]) {
      const page = await browser.newPage({ viewport: { width, height: 900 } });
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await page.goto(`${process.env.PREVIEW_URL || "http://127.0.0.1:5179"}/tests/fixtures/fiscal-output-preview.html`);
      await page.getByRole("button", { name: /Camiseta de algodão/ }).click();
      const review = page.getByRole("region", { name: "Revisão fiscal deste produto" });
      await review.getByRole("button", { name: /CST do PIS com 2 dígitos/ }).waitFor();
      await review.getByRole("button", { name: /CST do PIS com 2 dígitos/ }).click();
      assert.equal(await page.locator("#fiscal-pis-cofins").count(), 1, "Pendência aponta para a seção PIS e COFINS");
      await page.screenshot({ path: path.join(output, `${width}-pendente.png`), fullPage: true });
      await page.getByLabel("Origem da mercadoria", { exact: true }).waitFor();
      await page.getByLabel("CST PIS").fill("49");
      await page.getByLabel("CST COFINS").fill("49");
      await page.getByRole("button", { name: "Salvar tributação de saída" }).click();
      await page.getByText("Dados fiscais salvos para as próximas vendas.").waitFor();
      await review.getByText(/O contador ainda deve conferir/).waitFor();
      assert.equal(await page.getByLabel("Gravações simuladas").textContent(), "1");
      await page.getByLabel("Observação fiscal de saída").fill("Conferir com a contabilidade");
      assert.equal(await page.getByText("Dados fiscais salvos para as próximas vendas.").count(), 0, "Editar campo remove confirmação de salvamento");
      await page.getByRole("button", { name: "Com pendências" }).click();
      await page.getByText("Nenhum produto com dados pendentes.").waitFor();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, `${width}px sem overflow horizontal`);
      assert.deepEqual(errors, []);
      await page.screenshot({ path: path.join(output, `${width}.png`), fullPage: true });
      await page.close();
    }
    process.stdout.write("Saída fiscal: desktop/mobile OK\n");
  } finally { await browser.close(); }
})().catch((error) => { process.stderr.write(`${error.stack}\n`); process.exitCode = 1; });
