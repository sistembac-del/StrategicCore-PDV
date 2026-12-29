const fs = require("node:fs");
const path = require("node:path");

const installerPattern = /^CoreFlow PDV Setup \d+\.\d+\.\d+\.exe(?:\.blockmap)?$/;

function cleanupOldInstallers(releaseDir, version) {
  const currentInstaller = `CoreFlow PDV Setup ${version}.exe`;
  const removed = [];
  if (!fs.existsSync(releaseDir)) return removed;

  for (const entry of fs.readdirSync(releaseDir, { withFileTypes: true })) {
    if (!entry.isFile() || !installerPattern.test(entry.name)) continue;
    if (entry.name === currentInstaller || entry.name === `${currentInstaller}.blockmap`) continue;
    fs.rmSync(path.join(releaseDir, entry.name));
    removed.push(entry.name);
  }
  return removed;
}

if (require.main === module) {
  const releaseDir = path.resolve(__dirname, "..", "release");
  const version = require("../package.json").version;
  const removed = cleanupOldInstallers(releaseDir, version);
  console.log(removed.length ? `Instaladores antigos removidos: ${removed.join(", ")}` : "Nenhum instalador antigo encontrado.");
}

module.exports = { cleanupOldInstallers };
