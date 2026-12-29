const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const { chromium } = require("playwright");

(async () => {
  const browser = await chromium.launch({ headless: true, channel: process.env.PLAYWRIGHT_CHANNEL || undefined });
  const output = path.join(__dirname, "../output/fiscal/regras-qa-2026-09-30");
  await fs.mkdir(output, { recursive: true });
  try {
    for (const width of [1366, 375]) {
      const page = await browser.newPage({ viewport: { width, height: 900 } });
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await page.route("**/rest/v1/fiscal_saida_perfis**", async (route) => {
        await route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify([
          { id: "c4000000-0000-0000-0000-000000000001", empresa_id: "c2000000-0000-0000-0000-000000000001", nome: "Vestuário nacional", descricao: "" }
        ]) });
      });
      await page.route("**/rest/v1/fiscal_saida_regras**", async (route) => {
        await route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify([
          { id: "c5000000-0000-0000-0000-000000000001", empresa_id: "c2000000-0000-0000-0000-000000000001",
            perfil_id: "c4000000-0000-0000-0000-000000000001", nome: "Venda interna", versao: 1, prioridade: 100,
            vigente_de: "2026-09-01", vigente_ate: null, status: "ativa", resultado: { ncm: "61091000", cfop: "5102", origem: "0", csosn: "102", pis_cst: "49", cofins_cst: "49" },
            fonte_referencia: "Contabilidade de teste" }
        ]) });
      });
      await page.route("**/rest/v1/rpc/simular_regra_fiscal_saida", async (route) => {
        await route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({
          status: "REGRA", regra_id: "c5000000-0000-0000-0000-000000000001", nome: "Venda interna", versao: 1,
          resultado: { ncm: "61091000", cfop: "5102", origem: "0", csosn: "102", pis_cst: "49", cofins_cst: "49" },
          trace: [{ id: "c5000000-0000-0000-0000-000000000001", versao: 1, prioridade: 100 }], somente_simulacao: true
        }) });
      });
      await page.goto(`${process.env.PREVIEW_URL || "http://127.0.0.1:5179"}/tests/fixtures/fiscal-rules-preview.html`);
      await page.getByRole("heading", { name: "Perfis e regras de saída" }).waitFor();
      await page.getByText("Venda interna · v1").waitFor();
      assert.equal(await page.getByLabel("Fonte da orientação fiscal").count(), 0, "Formulário de nova regra começa fechado");
      await page.getByRole("button", { name: "Criar regra" }).click();
      await page.getByLabel("Fonte da orientação fiscal").waitFor();
      await page.getByRole("button", { name: "Sugerir CFOP 5102" }).click();
      assert.equal(await page.getByLabel("CFOP", { exact: true }).inputValue(), "5102");
      await page.getByLabel("Regime tributário").selectOption("simples_nacional");
      assert.equal(await page.getByLabel("Regime tributário").inputValue(), "simples_nacional");
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, `${width}px formulário sem overflow`);
      await page.screenshot({ path: path.join(output, `${width}-formulario.png`), fullPage: true });
      await page.getByRole("button", { name: "Fechar formulário" }).click();
      await page.getByLabel("Produto para simular").selectOption("c3000000-0000-0000-0000-000000000001");
      await page.getByRole("button", { name: "Simular" }).click();
      await page.getByText("Regra encontrada: Venda interna · v1").waitFor();
      await page.getByText("Ver regras consideradas (1)").click();
      await page.getByText("v1 · prioridade 100").waitFor();
      await page.getByText("Preencher este produto com a regra").waitFor();
      assert.equal(await page.getByRole("button", { name: "Salvar códigos neste produto" }).isDisabled(), true);
      await page.getByRole("checkbox", { name: /contador revisou estes códigos/ }).check();
      assert.equal(await page.getByRole("button", { name: "Salvar códigos neste produto" }).isEnabled(), true);
      await page.screenshot({ path: path.join(output, `${width}-revisao.png`), fullPage: true });
      await page.getByRole("button", { name: "Salvar códigos neste produto" }).click();
      await page.getByText("Códigos salvos no produto para novas vendas.", { exact: false }).waitFor();
      assert.equal(await page.getByLabel("Produtos salvos").textContent(), "1");
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, `${width}px sem overflow horizontal`);
      assert.deepEqual(errors, []);
      await page.screenshot({ path: path.join(output, `${width}.png`), fullPage: true });
      await page.close();
    }
    process.stdout.write("Perfis e regras fiscais: desktop/mobile OK\n");
  } finally { await browser.close(); }
})().catch((error) => { process.stderr.write(`${error.stack}\n`); process.exitCode = 1; });
