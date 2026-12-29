import { describe, expect, it } from "vitest";
import { createSaleAttemptTracker } from "./saleAttempt";

describe("checkout request identity", () => {
  const request = { empresaId: "a", itens: [{ produtoId: "p", quantidade: 1 }] };
  function tracker() {
    let id = 0;
    return createSaleAttemptTracker(() => `operation-${++id}`);
  }
  it("reuses the same key after an unconfirmed response", () => {
    const attempts = tracker();
    expect(attempts.keyFor(request)).toBe(attempts.keyFor(structuredClone(request)));
  });
  it("keeps earlier attempts when the cart changes and is restored", () => {
    const attempts = tracker();
    const key = attempts.keyFor(request);
    expect(attempts.keyFor({ ...request, desconto: 1 })).not.toBe(key);
    expect(attempts.keyFor(request)).toBe(key);
  });
  it("uses another key for a new confirmed sale with identical items", () => {
    const attempts = tracker();
    const key = attempts.keyFor(request);
    attempts.confirm(request);
    expect(attempts.keyFor(request)).not.toBe(key);
  });
  it("does not reuse another company's key", () => {
    const attempts = tracker();
    expect(attempts.keyFor(request)).not.toBe(attempts.keyFor({ ...request, empresaId: "b" }));
  });
});
