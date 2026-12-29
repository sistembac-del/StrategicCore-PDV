import { afterEach, expect, it, vi } from "vitest";
import { callFiscalApi } from "./fiscal.ts";

afterEach(() => vi.unstubAllGlobals());

function providerResponse(payload: unknown) {
  vi.stubGlobal("Deno", { env: { get: (name: string) => ({ FISCAL_API_URL: "https://fiscal.example", FISCAL_API_KEY: "test-only" })[name] } });
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(payload), { status: 200 })));
}

it("does not turn an unknown provider response into a rejected invoice eligible for retry", async () => {
  providerResponse({ status: "UNKNOWN" });
  await expect(callFiscalApi("/nfce/emitir", {})).rejects.toThrow("sem status reconhecido");
});

it("preserves pending and confirmed cancellation states", async () => {
  providerResponse({ status: "ENVIANDO" });
  expect((await callFiscalApi("/nfce/consultar", {})).status).toBe("ENVIANDO");
  providerResponse({ status: "CANCELADA", protocolo_cancelamento: "test-protocol" });
  expect((await callFiscalApi("/nfce/cancelar", {})).status).toBe("CANCELADA");
});
