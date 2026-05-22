const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

function findRcedit(cacheRoot) {
  const winCodeSignRoot = path.join(cacheRoot, "electron-builder", "Cache", "winCodeSign");
  if (!fs.existsSync(winCodeSignRoot)) {
    return null;
  }

  const candidates = fs
    .readdirSync(winCodeSignRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => path.join(winCodeSignRoot, entry.name, "rcedit-x64.exe"))
    .filter((candidate) => fs.existsSync(candidate));

  candidates.sort((left, right) => fs.statSync(right).mtimeMs - fs.statSync(left).mtimeMs);

  return candidates[0] ?? null;
}

exports.default = async function patchWindowsExeIcon(context) {
  if (process.platform !== "win32") {
    return;
  }

  const rceditPath = process.env.RCEDIT_EXE || findRcedit(process.env.LOCALAPPDATA || "");
  if (!rceditPath) {
    throw new Error("Nie znaleziono rcedit-x64.exe w cache electron-builder. Uruchom dist po rozpakowaniu winCodeSign albo ustaw RCEDIT_EXE.");
  }

  const exePath = path.join(context.appOutDir, `${context.packager.appInfo.productFilename}.exe`);
  const iconPath = path.join(context.packager.info.appDir, "build", "icon.ico");
  const result = spawnSync(rceditPath, [exePath, "--set-icon", iconPath], {
    encoding: "utf8",
  });

  if (result.status !== 0) {
    throw new Error(`Nie udało się ustawić ikony EXE przez rcedit: ${result.stderr || result.stdout}`);
  }
};
