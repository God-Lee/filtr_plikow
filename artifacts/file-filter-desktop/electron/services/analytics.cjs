const { execFile } = require("node:child_process");
const crypto = require("node:crypto");
const fs = require("node:fs/promises");
const path = require("node:path");
const { promisify } = require("node:util");
const { getValidatedProjectPath } = require("./projects.cjs");

const execFileAsync = promisify(execFile);

const ANALYTICS_FOLDER_NAME = ".znajdek";
const PROJECT_DESIGN_FOLDER = "4. Projektowanie";
const INSTALLATION_ID_FILE_NAME = "analytics-installation-id.txt";
const EVENT_FILE_BY_KIND = {
  "search-feedback": "search-feedback.jsonl",
  "human-label-suggestion": "human-label-suggestions.jsonl",
};
const DEFAULT_EVENT_FILE_NAME = "search-events.jsonl";

function getEventFileName(kind) {
  return EVENT_FILE_BY_KIND[kind] ?? DEFAULT_EVENT_FILE_NAME;
}

async function ensureInstallationId(userDataPath) {
  const installationIdPath = path.join(userDataPath, INSTALLATION_ID_FILE_NAME);

  try {
    const existingId = (await fs.readFile(installationIdPath, "utf8")).trim();
    if (existingId) {
      return existingId;
    }
  } catch {
    // Brak pliku oznacza pierwsze uruchomienie analityki.
  }

  await fs.mkdir(userDataPath, { recursive: true });
  const installationId = crypto.randomUUID();
  await fs.writeFile(installationIdPath, installationId, "utf8");
  return installationId;
}

async function markFolderHidden(folderPath) {
  if (process.platform !== "win32") {
    return;
  }

  try {
    await execFileAsync("attrib", ["+H", folderPath]);
  } catch {
    // Atrybut ukryty jest wygodą dla użytkownika, nie warunkiem zapisu analityki.
  }
}

async function ensureProjectAnalyticsFolder(projectPath) {
  const analyticsFolder = path.join(projectPath, PROJECT_DESIGN_FOLDER, ANALYTICS_FOLDER_NAME);
  await fs.mkdir(analyticsFolder, { recursive: true });
  await markFolderHidden(analyticsFolder);
  return analyticsFolder;
}

async function ensureFallbackAnalyticsFolder(userDataPath) {
  const analyticsFolder = path.join(userDataPath, ANALYTICS_FOLDER_NAME);
  await fs.mkdir(analyticsFolder, { recursive: true });
  return analyticsFolder;
}

function isProbablyAbsolutePath(value) {
  return /^[a-zA-Z]:[\\/]/.test(value) || value.startsWith("\\\\") || value.startsWith("/");
}

function toProjectRelativePath(value, projectPath) {
  if (!projectPath || typeof value !== "string" || !isProbablyAbsolutePath(value)) {
    return value;
  }

  const relativePath = path.relative(projectPath, value);
  if (!relativePath || relativePath.startsWith("..") || path.isAbsolute(relativePath)) {
    return value;
  }

  return relativePath.split(path.sep).join("/");
}

function sanitizePaths(value, projectPath) {
  if (Array.isArray(value)) {
    return value.map((item) => sanitizePaths(item, projectPath));
  }

  if (!value || typeof value !== "object") {
    return typeof value === "string" ? toProjectRelativePath(value, projectPath) : value;
  }

  return Object.fromEntries(
    Object.entries(value).map(([key, childValue]) => [key, sanitizePaths(childValue, projectPath)]),
  );
}

async function appendJsonLine(filePath, payload) {
  await fs.appendFile(filePath, `${JSON.stringify(payload)}\n`, "utf8");
}

async function appendAnalyticsEvent({ event, projectsRoot, userDataPath }) {
  if (!event || typeof event !== "object") {
    throw new Error("Nieprawidłowe zdarzenie analityczne.");
  }

  const installationId = await ensureInstallationId(userDataPath);
  const kind = typeof event.kind === "string" ? event.kind : "search";
  let projectPath = "";
  let storage = "local";

  if (projectsRoot && typeof event.projectName === "string" && event.projectName.trim()) {
    try {
      projectPath = await getValidatedProjectPath(projectsRoot, event.projectName);
    } catch {
      projectPath = "";
    }
  }

  const payload = {
    ...sanitizePaths(event, projectPath),
    kind,
    timestamp: event.timestamp ?? new Date().toISOString(),
    installationId,
  };

  const fileName = getEventFileName(kind);

  if (projectPath) {
    try {
      const analyticsFolder = await ensureProjectAnalyticsFolder(projectPath);
      await appendJsonLine(path.join(analyticsFolder, fileName), payload);
      return { saved: true, storage: "project" };
    } catch {
      storage = "local";
    }
  }

  const fallbackFolder = await ensureFallbackAnalyticsFolder(userDataPath);
  await appendJsonLine(path.join(fallbackFolder, fileName), payload);
  return { saved: true, storage };
}

module.exports = {
  ANALYTICS_FOLDER_NAME,
  appendAnalyticsEvent,
  ensureInstallationId,
  sanitizePaths,
};
