const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const { chromium } = require("playwright");

async function run() {
  const output = path.join(__dirname, "../output/fiscal/catalogos-2026-09-25/qa");
  await fs.mkdir(output, { recursive: true });
  const browser = await chromium.launch({ headless: true, channel: process.env.PLAYWRIGHT_CHANNEL || undefined });
  const errors = [];
  try {
    const page = await browser.newPage({ viewport: { width: 1366, height: 1000 } });
    page.on("pageerror", (error) => errors.push(error.message));
    const url = `${process.env.PREVIEW_URL || "http://127.0.0.1:5178"}/tests/fixtures/catalog-preview.html`;
    await page.goto(url);
    await page.getByLabel("Origem da mercadoria", { exact: true }).waitFor();
    await page.waitForFunction(() => !document.querySelector('select')?.disabled);
    for (const label of ["NCM", "CFOP de saída", "Origem da mercadoria", "CSOSN", "CST do ICMS"])
      assert.equal(await page.getByLabel(label, { exact: true }).inputValue(), "", `${label} must start empty`);

    await page.getByRole("button", { name: "Consultar NCM", exact: true }).click();
    const query = page.getByRole("textbox", { name: "Buscar NCM por código ou descrição", exact: true });
    await query.fill("algodao camisetas");
    await page.getByRole("button", { name: /61091000/ }).click();
    assert.equal(await page.getByLabel("NCM", { exact: true }).inputValue(), "61091000");
    assert.equal(await page.getByLabel("CFOP de saída", { exact: true }).inputValue(), "");
    await page.getByRole("button", { name: /2805900/ }).waitFor();
    assert.equal(await page.getByLabel("CEST", { exact: true }).inputValue(), "", "candidates require confirmation");
    await page.getByLabel("NCM", { exact: true }).fill("6109.10.00");
    assert.equal(await page.getByLabel("NCM", { exact: true }).inputValue(), "61091000");

    await page.getByRole("button", { name: "Consultar CFOP de saída", exact: true }).click();
    await page.getByRole("textbox", { name: "Buscar CFOP de saída por código ou descrição", exact: true }).fill("5102");
    await page.getByRole("button", { name: /5102/ }).click();
    await page.getByLabel("Origem da mercadoria", { exact: true }).selectOption("0");
    await page.getByLabel("CSOSN", { exact: true }).selectOption("102");
    await page.getByLabel("CST do ICMS", { exact: true }).selectOption("00");
    assert.equal(await page.getByLabel("CSOSN", { exact: true }).inputValue(), "");
    await page.getByLabel("CSOSN", { exact: true }).selectOption("102");
    assert.equal(await page.getByLabel("CST do ICMS", { exact: true }).inputValue(), "");
    assert.equal(await page.getByLabel("CST do ICMS", { exact: true }).locator('option[value="12"]').count(), 0);

    const ncmInput = page.getByLabel("NCM", { exact: true });
    const cestInput = page.getByLabel("CEST", { exact: true });
    const cestQuery = page.getByRole("textbox", { name: "Buscar CEST por código ou descrição", exact: true });
    await ncmInput.fill("25232910");
    await page.getByRole("button", { name: /0500100/ }).waitFor();
    assert.equal(await page.getByRole("list", { name: "Resultados CEST" }).getByRole("button").count(), 1);
    assert.equal(await cestInput.inputValue(), "", "even a sole candidate requires confirmation");
    await ncmInput.fill("0401.10.10");
    const cestResult = page.getByRole("button", { name: /1701600/ });
    await cestResult.waitFor();
    assert.equal(await ncmInput.evaluate((input) => document.activeElement === input), true, "automatic lookup must not steal focus");
    assert.equal(await cestInput.inputValue(), "");
    assert.equal(await page.getByRole("list", { name: "Resultados CEST" }).getByRole("button").count(), 4);
    await cestResult.click();
    assert.equal(await cestInput.inputValue(), "", "a candidate click is not fiscal confirmation");
    await page.getByRole("button", { name: "Confirmar referência", exact: true }).click();
    assert.equal(await cestInput.inputValue(), "1701600");
    assert.equal(await page.getByLabel("CSOSN", { exact: true }).inputValue(), "102");
    await ncmInput.fill("0401.10.10");
    assert.equal(await cestInput.inputValue(), "1701600", "format-only changes preserve the reference");

    await ncmInput.fill("85166000");
    await page.getByRole("button", { name: /2104700/ }).waitFor();
    assert.equal(await cestInput.inputValue(), "", "a different NCM clears the old CEST");
    assert.equal(await cestResult.count(), 0);
    await cestQuery.fill("2104601");
    await page.getByText("Nenhum candidato corresponde ao filtro para este NCM.", { exact: true }).waitFor();
    await ncmInput.fill("0401");
    assert.equal(await page.getByRole("button", { name: "Consultar CEST", exact: true }).isDisabled(), true);
    assert.equal(await cestQuery.count(), 0);
    await ncmInput.fill("99999999");
    await page.getByText("Nenhum CEST encontrado para este NCM nesta referência. Isso não confirma dispensa de CEST.", { exact: true }).waitFor();
    await ncmInput.fill("04011010");
    await cestResult.waitFor();
    assert.equal(await cestQuery.inputValue(), "", "NCM change resets the old query");
    for (const [name, width, height] of [["desktop", 1366, 1000], ["mobile", 375, 900]]) {
      await page.setViewportSize({ width, height });
      await page.screenshot({ path: path.join(output, `${name}.png`), fullPage: true });
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
      assert.equal(overflow, false, `${name}: horizontal overflow`);
    }
    await cestQuery.press("Escape");
    assert.equal(await cestQuery.isVisible(), false);
    await page.getByRole("button", { name: "Validar formulário de teste", exact: true }).click();
    await page.getByText("Formulário válido. Nenhum dado gravado.", { exact: true }).waitFor();

    await page.route("**/situacoes.json", (route) => route.fulfill({ status: 503, body: "offline" }));
    await page.reload();
    await page.getByText("Catálogo indisponível. Consulta não realizada.", { exact: true }).waitFor();
    assert.equal(await page.getByLabel("CSOSN", { exact: true }).isDisabled(), true);
    await page.unroute("**/situacoes.json");
    await page.getByRole("button", { name: "Recarregar situações fiscais", exact: true }).click();
    await page.waitForFunction(() => !document.querySelector('select')?.disabled);
    await page.route("**/cest.json", (route) => route.fulfill({ status: 503, body: "offline" }));
    await page.reload();
    await ncmInput.fill("04011010");
    await page.getByRole("button", { name: "Recarregar CEST", exact: true }).waitFor();
    assert.equal(await cestInput.inputValue(), "");
    await page.unroute("**/cest.json");
    await page.getByRole("button", { name: "Recarregar CEST", exact: true }).click();
    await cestResult.waitFor();
    assert.deepEqual(errors, []);
    console.log("PASS: search, formatting, automatic CEST candidates by NCM, manual confirmation, reset on NCM change, no tax inference, exclusive CST/CSOSN, revoked/future exclusion, desktop/mobile, keyboard, offline/retry.");
    console.log(`Screenshots: ${output}`);
  } finally {
    await browser.close();
  }
}
run().catch((error) => { console.error(error); process.exitCode = 1; });
