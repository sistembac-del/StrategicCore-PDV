const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const { chromium } = require("playwright");

(async () => {
  const browser = await chromium.launch({ headless: true, channel: process.env.PLAYWRIGHT_CHANNEL || undefined });
  const output = path.join(__dirname, "../output/fiscal/lote-qa-2026-12-15");
  await fs.mkdir(output, { recursive: true });
  try {
    for (const width of [1366, 375]) {
      const page = await browser.newPage({ viewport: { width, height: 900 } });
      const errors = [];
      const applied = [];
      const linked = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await page.route("**/rest/v1/rpc/simular_regra_fiscal_saida", async (route) => {
        const input = route.request().postDataJSON();
        const blocked = input.p_produto_id.endsWith("3");
        await route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(blocked
          ? { status: "SEM_REGRA", trace: [] }
          : { status: "REGRA", regra_id: "c5000000-0000-0000-0000-000000000001", nome: "Venda interna", versao: 1,
            resultado: { ncm: "61091000", cfop: "5102", origem: "0", csosn: "102", pis_cst: "49", cofins_cst: "49" }, trace: [] }) });
      });
      await page.route("**/rest/v1/rpc/vincular_perfil_fiscal_saida_lote", async (route) => {
        linked.push(route.request().postDataJSON());
        await route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: "1" });
      });
      await page.route("**/rest/v1/rpc/aplicar_regra_fiscal_saida_lote", async (route) => {
        applied.push(route.request().postDataJSON());
        await route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: "2" });
      });
      await page.goto(`${process.env.PREVIEW_URL || "http://127.0.0.1:5184"}/tests/fixtures/fiscal-batch-preview.html`);
      await page.getByLabel("NCM dos produtos").selectOption("61091000");
      await page.getByRole("checkbox", { name: /CAM-3/ }).check();
      await page.getByRole("button", { name: "Vincular 1 ao perfil" }).click();
      await page.getByText("1 produto(s) vinculado(s)", { exact: false }).waitFor();
      assert.equal(linked.length, 1);
      await page.getByLabel("Regra de saída aprovada").selectOption("c5000000-0000-0000-0000-000000000001");
      await page.getByRole("button", { name: "Revisar lote" }).click();
      await page.getByText("Prévia: 0 a alterar · 1 bloqueado(s)").waitFor();
      assert.equal(await page.getByRole("button", { name: /Aplicar a/ }).count(), 0);
      await page.getByRole("checkbox", { name: /CAM-3/ }).uncheck();
      await page.getByRole("checkbox", { name: /CAM-1/ }).check();
      await page.getByRole("checkbox", { name: /CAM-2/ }).check();
      await page.getByRole("button", { name: "Revisar lote" }).click();
      await page.getByText("Prévia: 2 a alterar").waitFor();
      await page.screenshot({ path: path.join(output, `${width}-revisao.png`), fullPage: true });
      assert.equal(await page.getByRole("button", { name: "Aplicar a 2 produto(s)" }).isDisabled(), true);
      await page.getByRole("checkbox", { name: /contador aprovou esta regra/ }).check();
      await page.getByRole("button", { name: "Aplicar a 2 produto(s)" }).click();
      await page.getByText("2 produto(s) atualizado(s)", { exact: false }).waitFor();
      assert.equal(applied.length, 1);
      assert.equal(applied[0].p_produtos.length, 2);
      assert.equal(applied[0].p_referencia_contabil, "Parecer da contabilidade");
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, `${width}px sem overflow`);
      assert.deepEqual(errors, []);
      await page.close();
    }
    process.stdout.write("Revisão fiscal em lote: desktop/mobile OK\n");
  } finally { await browser.close(); }
})().catch((error) => { process.stderr.write(`${error.stack}\n`); process.exitCode = 1; });
