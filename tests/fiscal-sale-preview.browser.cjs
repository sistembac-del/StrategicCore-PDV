const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const { chromium } = require("playwright");

(async () => {
  const browser = await chromium.launch({ headless: true, channel: process.env.PLAYWRIGHT_CHANNEL || undefined });
  const output = path.join(__dirname, "../output/fiscal/previa-qa-2026-09-30");
  await fs.mkdir(output, { recursive: true });
  try {
    for (const width of [1366, 375]) {
      const page = await browser.newPage({ viewport: { width, height: 900 } });
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await page.goto(`${process.env.PREVIEW_URL || "http://127.0.0.1:5179"}/tests/fixtures/fiscal-preview.html`);
      await page.getByRole("button", { name: /Venda TESTE001/ }).click();
      const preview = page.getByRole("region", { name: "Prévia fiscal da venda" });
      await preview.getByText("Dados dos itens").waitFor();
      await preview.getByText("Não calculados").waitFor();
      await preview.getByText(/não valida a tributação/).waitFor();
      assert.equal(await preview.getByText("Bruto").isVisible(), false, "Detalhes começam recolhidos quando não há pendência");
      await preview.getByText("Ver códigos e valores").click();
      await preview.getByText("Bruto").waitFor();
      await preview.getByText("R$ 258,00").first().waitFor();
      await preview.getByRole("button", { name: "Comparar com regra atual" }).click();
      await preview.getByText("Regra atual: Varejo teste · v2").waitFor();
      await preview.getByText("1 código diferente da venda").waitFor();
      const comparison = preview.locator(".fiscal-preview-comparison");
      assert.deepEqual(await comparison.locator("tbody tr").first().locator("th, td").allTextContents(), ["CFOP", "5102", "5101"]);
      await page.getByLabel("Somente leitura").check();
      assert.equal(await preview.getByText(/Regra atual: Varejo teste/).count(), 0, "Revogar permissão oculta a simulação em cache");
      await page.getByLabel("Somente leitura").uncheck();
      assert.equal(await page.getByText("Chamadas simuladas: 0").isVisible(), true, "Prévia não emite nota");
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, `${width}px sem overflow`);
      await page.screenshot({ path: path.join(output, `${width}.png`), fullPage: true });
      await page.getByRole("button", { name: /Venda TESTE002/ }).click();
      await preview.getByText(/NCM com 8 dígitos/).waitFor();
      assert.equal(await preview.getByText("Bruto").isVisible(), true, "Detalhes com pendência começam abertos");
      assert.equal(await preview.getByText(/Regra atual: Varejo teste/).count(), 0, "A regra anterior não vaza para outra venda");
      assert.deepEqual(errors, []);
      await page.close();
    }
    process.stdout.write("Prévia fiscal: snapshot, pendências e comparação de regras OK em desktop/mobile\n");
  } finally { await browser.close(); }
})().catch((error) => { process.stderr.write(`${error.stack}\n`); process.exitCode = 1; });
