const fs = require("node:fs/promises");
const { constants: fsConstants } = require("node:fs");
const path = require("node:path");

async function directoryExists(targetPath) {
  try {
    const stat = await fs.stat(targetPath);
    return stat.isDirectory();
  } catch {
    return false;
  }
}

async function pathExists(targetPath) {
  try {
    await fs.access(targetPath, fsConstants.F_OK);
    return true;
  } catch {
    return false;
  }
}

function normalizePathForComparison(targetPath) {
  const resolvedPath = path.resolve(targetPath);
  return process.platform === "win32" ? resolvedPath.toLowerCase() : resolvedPath;
}

function isPathInside(parentPath, childPath) {
  const parent = normalizePathForComparison(parentPath);
  const child = normalizePathForComparison(childPath);
  const relative = path.relative(parent, child);

  return relative === "" || (!!relative && !relative.startsWith("..") && !path.isAbsolute(relative));
}

module.exports = {
  directoryExists,
  isPathInside,
  pathExists,
};
