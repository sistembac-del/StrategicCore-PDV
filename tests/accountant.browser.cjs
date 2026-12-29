const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const { chromium } = require("playwright");

const companies = ["f2000000-0000-0000-0000-000000000001", "f2000000-0000-0000-0000-000000000002"];
const base = process.env.PREVIEW_URL || "http://127.0.0.1:5184";

(async () => {
  const browser = await chromium.launch({ headless: true, channel: process.env.PLAYWRIGHT_CHANNEL || undefined });
  const output = path.join(__dirname, "../output/fiscal/contador-qa-2026-12-15");
  await fs.mkdir(output, { recursive: true });
  try {
    for (const width of [1366, 375]) {
      const page = await browser.newPage({ viewport: { width, height: 900 } });
      const errors = [];
      const saves = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await page.route("**/rest/v1/rpc/contador_produtos_fiscais", async (route) => {
        const companyId = route.request().postDataJSON().p_empresa_id;
        const letter = companyId === companies[0] ? "A" : "B";
        await route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify([{
          id: companyId.replace("f2", "f3"), codigo: `CAM-${letter}`, descricao: `Camiseta ${letter}`,
          codigo_barras: "", ncm: "61091000", cest: "", cfop: "5102", origem: "0", csosn: "102",
          cst: "", unidade: "UN", unidade_comercial_fiscal: "UN", pis_situacao_tributaria: "49",
          cofins_situacao_tributaria: "49", ativo: true, updated_at: "2026-12-15T10:00:00Z"
        }]) });
      });
      await page.route("**/rest/v1/rpc/salvar_tributacao_saida", async (route) => {
        saves.push(route.request().postDataJSON());
        await route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: "null" });
      });
      for (const table of ["fiscal_saida_perfis", "fiscal_saida_regras"]) {
        await page.route(`**/rest/v1/${table}**`, async (route) => {
          await route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: "[]" });
        });
      }
      await page.goto(`${base}/tests/fixtures/accountant-preview.html`);
      await page.getByText("Camiseta A").waitFor();
      assert.equal(await page.getByText("PDV / Vendas").count(), 0);
      await page.getByLabel("Empresa para revisão fiscal").selectOption(companies[1]);
      await page.getByText("Camiseta B").waitFor();
      assert.equal(await page.getByText("Camiseta A").count(), 0);
      await page.getByRole("button", { name: /Camiseta B/ }).click();
      await page.getByRole("button", { name: "Salvar tributação de saída" }).click();
      await page.getByText("Dados fiscais salvos. Vendas anteriores não foram alteradas.").waitFor();
      assert.equal(saves.length, 1);
      assert.equal(saves[0].p_empresa_id, companies[1]);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, `${width}px portal sem overflow`);
      await page.screenshot({ path: path.join(output, `${width}-portal.png`), fullPage: true });
      await page.getByRole("tab", { name: "Perfis e regras" }).click();
      await page.getByRole("heading", { name: "Perfis e regras de saída" }).waitFor();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, `${width}px regras sem overflow`);
      await page.close();

      const admin = await browser.newPage({ viewport: { width, height: 900 } });
      const adminErrors = [];
      let accounts = [];
      let saved = null;
      admin.on("pageerror", (error) => adminErrors.push(error.message));
      await admin.route("**/functions/v1/core-admin-accountants", async (route) => {
        const input = route.request().postDataJSON();
        if (input.action === "list") {
          await route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ data: accounts }) });
        } else {
          saved = input;
          const invited = accounts.length === 0;
          accounts = [{ id: "accountant", email: input.email, name: "", companies: input.company_ids.map((empresaId) => ({ empresaId, nome: "Loja" })) }];
          await route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ data: { id: "accountant", email: input.email, invited, companyIds: input.company_ids } }) });
        }
      });
      await admin.goto(`${base}/tests/fixtures/accountant-preview.html?mode=admin`);
      await admin.getByRole("heading", { name: "Contadores" }).waitFor();
      await admin.getByLabel("E-mail do contador").fill("contador@escritorio.test");
      await admin.getByRole("checkbox", { name: /Loja A/ }).check();
      await admin.getByRole("checkbox", { name: /Loja B/ }).check();
      await admin.getByRole("button", { name: "Enviar convite" }).click();
      await admin.getByText("Convite enviado ao contador", { exact: false }).waitFor();
      assert.deepEqual(saved.company_ids, companies);
      await admin.getByRole("button", { name: "Gerenciar" }).click();
      await admin.getByRole("checkbox", { name: /Loja A/ }).uncheck();
      await admin.getByRole("checkbox", { name: /Loja B/ }).uncheck();
      assert.equal(await admin.getByRole("button", { name: "Revogar acessos" }).isDisabled(), true);
      await admin.getByRole("checkbox", { name: /Confirmo a revogação/ }).check();
      await admin.getByRole("button", { name: "Revogar acessos" }).click();
      await admin.getByText("Acesso do contador revogado", { exact: false }).waitFor();
      assert.deepEqual(saved.company_ids, []);
      assert.equal(await admin.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, `${width}px admin sem overflow`);
      assert.deepEqual(errors, []);
      assert.deepEqual(adminErrors, []);
      await admin.screenshot({ path: path.join(output, `${width}-admin.png`), fullPage: true });
      await admin.close();

      const revoked = await browser.newPage({ viewport: { width, height: 900 } });
      await revoked.goto(`${base}/tests/fixtures/accountant-preview.html?mode=revoked`);
      await revoked.getByText("Nenhuma empresa está autorizada para esta conta.", { exact: false }).waitFor();
      assert.equal(await revoked.getByText("Criar empresa").count(), 0);
      await revoked.close();
    }
    process.stdout.write("Contador e empresas: desktop/mobile OK\n");
  } finally { await browser.close(); }
})().catch((error) => { process.stderr.write(`${error.stack}\n`); process.exitCode = 1; });
