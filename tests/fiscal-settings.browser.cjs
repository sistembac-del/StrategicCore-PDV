const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const { chromium } = require("playwright");

(async () => {
  const browser = await chromium.launch({ headless: true, channel: process.env.PLAYWRIGHT_CHANNEL || undefined });
  const output = path.join(__dirname, "../output/fiscal/emissor-qa-2026-09-30");
  await fs.mkdir(output, { recursive: true });
  try {
    for (const width of [1366, 375]) {
      const page = await browser.newPage({ viewport: { width, height: 900 } });
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await page.goto(`${process.env.PREVIEW_URL || "http://127.0.0.1:5179"}/tests/fixtures/fiscal-settings-preview.html`);
      await page.getByRole("heading", { name: "Configurações Fiscais" }).waitFor();
      await page.getByText("Pendentes", { exact: true }).waitFor();
      await page.getByLabel("Série da NFC-e").fill("2");
      await page.getByLabel("Próximo número da NFC-e").fill("5");
      await page.getByRole("button", { name: "Salvar emissor" }).click();
      await page.getByText("Cadastradas", { exact: true }).waitFor();
      await page.getByLabel("Token da empresa na Focus (homologação)").fill("token-ficticio-local");
      await page.getByRole("button", { name: "Salvar token de homologação" }).click();
      await page.getByText("Token da empresa salvo").waitFor();
      assert.equal(await page.getByLabel("Token da empresa na Focus (homologação)").inputValue(), "", "Token é limpo após salvar");
      await page.getByText("Detalhes técnicos da conexão").click();
      await page.getByText("homologacao.focusnfe.com.br").waitFor();
      assert.equal(await page.getByLabel("Gravações simuladas").textContent(), "2");
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, `${width}px sem overflow horizontal`);
      assert.deepEqual(errors, []);
      await page.screenshot({ path: path.join(output, `${width}.png`), fullPage: true });
      await page.close();
    }
    process.stdout.write("Emissor e integração: desktop/mobile OK\n");
  } finally {
    await browser.close();
  }
})().catch((error) => { process.stderr.write(`${error.stack}\n`); process.exitCode = 1; });
