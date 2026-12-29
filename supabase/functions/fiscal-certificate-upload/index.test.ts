import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const mockAuth = vi.hoisted(() => ({
  user: vi.fn(), role: vi.fn(), service: vi.fn()
}));
vi.mock("../_shared/supabase.ts", () => ({
  getAuthenticatedUser: mockAuth.user,
  assertCompanyRole: mockAuth.role,
  createServiceClient: mockAuth.service
}));

let handler: (request: Request) => Promise<Response>;
const key = btoa(String.fromCharCode(...new Uint8Array(32).fill(17)));
beforeAll(async () => {
  vi.stubGlobal("Deno", {
    serve: (callback: typeof handler) => { handler = callback; },
    env: { get: (name: string) => name === "FISCAL_ENCRYPTION_KEY" ? key : undefined }
  });
  await import("./index.ts");
});

function request(filename = "test.pfx") {
  const form = new FormData();
  const bytes = new Uint8Array(128);
  bytes[0] = 0x30;
  form.set("empresa_id", "11111111-1111-4111-8111-111111111111");
  form.set("senha", "dummy-password");
  form.set("certificado", new File([bytes], filename, { type: "application/x-pkcs12" }));
  return new Request("http://localhost", { method: "POST", body: form });
}

function mockedService() {
  const upload = vi.fn(async () => ({ error: null }));
  const remove = vi.fn(async () => ({ error: null }));
  const upsert = vi.fn((payload: Record<string, unknown>) => ({
    select: () => ({ single: async () => ({ data: { certificado_enviado: payload.certificado_enviado,
      certificado_configurado: payload.certificado_configurado }, error: null }) })
  }));
  const service = {
    storage: { from: () => ({ upload, remove }) },
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }),
      upsert
    })
  };
  mockAuth.service.mockReturnValue(service);
  return { upload, upsert, remove };
}

describe("protected A1 upload endpoint", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuth.user.mockResolvedValue({ id: "admin-a" });
    mockAuth.role.mockResolvedValue("admin");
  });
  it("rejects callers without company administration before reading the file", async () => {
    mockAuth.role.mockRejectedValue(new Error("Usuario sem permissao para esta empresa."));
    const { upload } = mockedService();
    expect((await handler(request())).status).toBe(400);
    expect(upload).not.toHaveBeenCalled();
  });
  it("rejects a file with an invalid extension before storage", async () => {
    const { upload } = mockedService();
    expect((await handler(request("test.pdf"))).status).toBe(400);
    expect(upload).not.toHaveBeenCalled();
  });
  it("stores the PFX privately and seals the password without marking it validated", async () => {
    const { upload, upsert } = mockedService();
    const response = await handler(request());
    expect(response.status).toBe(200);
    expect(upload).toHaveBeenCalledTimes(1);
    const payload = upsert.mock.calls[0][0];
    expect(payload.certificado_enviado).toBe(true);
    expect(payload.certificado_configurado).toBe(false);
    expect(String(payload.certificado_senha_cifrada)).toMatch(/^v1:/);
    expect(JSON.stringify(payload)).not.toContain("dummy-password");
    expect(await response.text()).not.toContain("dummy-password");
  });
});
