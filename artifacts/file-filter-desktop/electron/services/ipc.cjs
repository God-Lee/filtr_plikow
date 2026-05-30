const { app, dialog, ipcMain, shell } = require("electron");
const fs = require("node:fs/promises");
const path = require("node:path");
const { appendAnalyticsEvent } = require("./analytics.cjs");
const { copyNamingFiles, listNamingFiles } = require("./naming.cjs");
const { loadDecodingDictionary } = require("./decoding-config.cjs");
const { exportMissingHumanLabelsWorkbook } = require("./missing-human-labels.cjs");
const { exportProjectProfile } = require("./project-profile.cjs");
const { listProjects, scanProject } = require("./projects.cjs");
const { chooseDirectory, exportInvalidFilesReport } = require("./report.cjs");
const { isPathInside } = require("./fs-utils.cjs");
const { loadSettings, saveSettings } = require("./settings.cjs");
const {
  changeNamingStandardAdminPassword,
  exportNamingStandardWorkbook,
  listNamingStandardVersions,
  loadNamingStandard,
  publishNamingStandard,
  saveNamingStandard,
  setNamingStandardAdminPassword,
  verifyNamingStandardAdminPassword,
} = require("./standard-config.cjs");

async function chooseProjectsRoot() {
  const selected = await dialog.showOpenDialog({
    title: "Wybierz folder ESP - Realizacje",
    properties: ["openDirectory"],
  });

  if (selected.canceled || selected.filePaths.length === 0) {
    return loadSettings();
  }

  const currentSettings = await loadSettings();
  return saveSettings({
    projectsRoot: selected.filePaths[0],
    favoriteProjects: currentSettings.favoriteProjects,
    compactMode: currentSettings.compactMode,
    decodingTemplates: currentSettings.decodingTemplates,
  });
}

async function getRealPath(targetPath, missingMessage) {
  try {
    return await fs.realpath(targetPath);
  } catch {
    throw new Error(missingMessage);
  }
}

async function getSafeProjectTargetPath(settings, targetPath) {
  if (typeof targetPath !== "string" || targetPath.trim().length === 0) {
    throw new Error("Nie wskazano pliku lub folderu do otwarcia.");
  }

  if (!settings.projectsRoot) {
    throw new Error("Najpierw wybierz folder ESP - Realizacje.");
  }

  const projectsRootRealPath = await getRealPath(
    settings.projectsRoot,
    "Wybrany folder projektów nie jest dostępny. Wybierz folder ponownie.",
  );
  const targetRealPath = await getRealPath(targetPath, "Nie znaleziono wskazanego pliku lub folderu.");

  if (!isPathInside(projectsRootRealPath, targetRealPath)) {
    throw new Error("Znajdek może otwierać tylko pliki i foldery z wybranego folderu ESP - Realizacje.");
  }

  return targetRealPath;
}

async function openPathOrThrow(targetPath, failurePrefix) {
  const result = await shell.openPath(targetPath);
  if (result) {
    throw new Error(`${failurePrefix}: ${result}`);
  }
}

function registerIpcHandlers() {
  ipcMain.handle("settings:get", async () => loadSettings());
  ipcMain.handle("standard:get", async (_event, versionKey) => {
    const settings = await loadSettings();
    return loadNamingStandard({ projectsRoot: settings.projectsRoot, versionKey });
  });
  ipcMain.handle("standard:listVersions", async () => {
    const settings = await loadSettings();
    return listNamingStandardVersions({ projectsRoot: settings.projectsRoot });
  });
  ipcMain.handle("standard:save", async (_event, values, versionKey) => {
    const settings = await loadSettings();
    return saveNamingStandard(values, { projectsRoot: settings.projectsRoot, versionKey });
  });
  ipcMain.handle("standard:publish", async (_event, values, versionKey) => {
    const settings = await loadSettings();
    return publishNamingStandard(values, { projectsRoot: settings.projectsRoot, versionKey });
  });
  ipcMain.handle("standard:setAdminPassword", async (_event, password) => {
    const settings = await loadSettings();
    return setNamingStandardAdminPassword(password, { projectsRoot: settings.projectsRoot });
  });
  ipcMain.handle("standard:verifyAdminPassword", async (_event, password) => {
    const settings = await loadSettings();
    return verifyNamingStandardAdminPassword(password, { projectsRoot: settings.projectsRoot });
  });
  ipcMain.handle("standard:changeAdminPassword", async (_event, currentPassword, nextPassword) => {
    const settings = await loadSettings();
    return changeNamingStandardAdminPassword(currentPassword, nextPassword, { projectsRoot: settings.projectsRoot });
  });
  ipcMain.handle("standard:exportWorkbook", async (_event, versionKey) => {
    const settings = await loadSettings();
    return exportNamingStandardWorkbook({ projectsRoot: settings.projectsRoot, versionKey });
  });
  ipcMain.handle("settings:chooseRoot", async () => chooseProjectsRoot());
  ipcMain.handle("settings:updateFavorites", async (_event, favoriteProjects) => {
    const currentSettings = await loadSettings();
    return saveSettings({
      ...currentSettings,
      favoriteProjects,
    });
  });
  ipcMain.handle("settings:updateCompactMode", async (_event, compactMode) => {
    const currentSettings = await loadSettings();
    return saveSettings({
      ...currentSettings,
      compactMode,
    });
  });
  ipcMain.handle("settings:updateDecodingTemplates", async (_event, decodingTemplates) => {
    const currentSettings = await loadSettings();
    const normalizedTemplates = JSON.parse(JSON.stringify(decodingTemplates ?? []));
    return saveSettings({
      ...currentSettings,
      decodingTemplates: normalizedTemplates,
    });
  });
  ipcMain.handle("projects:list", async () => {
    const settings = await loadSettings();
    if (!settings.projectsRoot) {
      return [];
    }

    return listProjects(settings.projectsRoot);
  });
  ipcMain.handle("projects:scan", async (_event, projectName) => {
    const settings = await loadSettings();
    return scanProject(settings.projectsRoot, projectName);
  });
  ipcMain.handle("projects:exportProfile", async (_event, projectName, options) => {
    const settings = await loadSettings();
    return exportProjectProfile(settings.projectsRoot, projectName, options);
  });
  ipcMain.handle("analytics:log", async (_event, event) => {
    const settings = await loadSettings();
    return appendAnalyticsEvent({
      event,
      projectsRoot: settings.projectsRoot,
      userDataPath: app.getPath("userData"),
    });
  });
  ipcMain.handle("decoding:getDictionary", async () => loadDecodingDictionary());
  ipcMain.handle("dialog:chooseDirectory", async (_event, title) => chooseDirectory(title));
  ipcMain.handle("report:exportInvalidFiles", async (_event, files) => exportInvalidFilesReport(files));
  ipcMain.handle("report:exportMissingHumanLabels", async () => {
    const settings = await loadSettings();
    return exportMissingHumanLabelsWorkbook(settings.projectsRoot);
  });
  ipcMain.handle("naming:listFiles", async (_event, folderPath) => listNamingFiles(folderPath));
  ipcMain.handle("naming:copyFiles", async (_event, items) => copyNamingFiles(items));
  ipcMain.handle("shell:openFile", async (_event, targetPath) =>
    openPathOrThrow(path.resolve(targetPath), "Nie udało się otworzyć pliku"),
  );
  ipcMain.handle("shell:openFolder", async (_event, targetPath) =>
    openPathOrThrow(path.resolve(targetPath), "Nie udało się otworzyć folderu"),
  );
  ipcMain.handle("shell:openProjectFile", async (_event, targetPath) => {
    const settings = await loadSettings();
    const safeTargetPath = await getSafeProjectTargetPath(settings, targetPath);
    await openPathOrThrow(safeTargetPath, "Nie udało się otworzyć pliku");
  });
  ipcMain.handle("shell:showProjectItemInFolder", async (_event, targetPath) => {
    const settings = await loadSettings();
    const safeTargetPath = await getSafeProjectTargetPath(settings, targetPath);
    shell.showItemInFolder(safeTargetPath);
  });
}

module.exports = {
  registerIpcHandlers,
};
