const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { cleanupOldInstallers } = require("../scripts/cleanup-old-installers.cjs");

describe("installer cleanup", () => {
  it("keeps the current installer and unrelated files", () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), "coreflow-installer-test-"));
    try {
      for (const name of [
        "CoreFlow PDV Setup 0.1.0.exe",
        "CoreFlow PDV Setup 0.1.0.exe.blockmap",
        "CoreFlow PDV Setup 0.1.1.exe",
        "CoreFlow PDV Setup 0.1.1.exe.blockmap",
        "CoreFlow PDV Setup.rar"
      ]) fs.writeFileSync(path.join(directory, name), "test");

      assert.deepEqual(cleanupOldInstallers(directory, "0.1.1").sort(), [
        "CoreFlow PDV Setup 0.1.0.exe",
        "CoreFlow PDV Setup 0.1.0.exe.blockmap"
      ]);
      assert.deepEqual(fs.readdirSync(directory).sort(), [
        "CoreFlow PDV Setup 0.1.1.exe",
        "CoreFlow PDV Setup 0.1.1.exe.blockmap",
        "CoreFlow PDV Setup.rar"
      ]);
    } finally {
      const resolved = path.resolve(directory);
      if (!resolved.startsWith(path.resolve(os.tmpdir()) + path.sep)) throw new Error("Diretorio temporario invalido.");
      fs.rmSync(resolved, { recursive: true, force: true });
    }
  });
});
