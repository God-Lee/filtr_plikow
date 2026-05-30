const { contextBridge, ipcRenderer, webUtils } = require("electron");

contextBridge.exposeInMainWorld("fileFilterApi", {
  getSettings: () => ipcRenderer.invoke("settings:get"),
  getNamingStandard: (versionKey) => ipcRenderer.invoke("standard:get", versionKey),
  listNamingStandardVersions: () => ipcRenderer.invoke("standard:listVersions"),
  saveNamingStandard: (values, versionKey) => ipcRenderer.invoke("standard:save", values, versionKey),
  publishNamingStandard: (values, versionKey) => ipcRenderer.invoke("standard:publish", values, versionKey),
  setNamingStandardAdminPassword: (password) => ipcRenderer.invoke("standard:setAdminPassword", password),
  verifyNamingStandardAdminPassword: (password) => ipcRenderer.invoke("standard:verifyAdminPassword", password),
  changeNamingStandardAdminPassword: (currentPassword, nextPassword) =>
    ipcRenderer.invoke("standard:changeAdminPassword", currentPassword, nextPassword),
  exportNamingStandardWorkbook: (versionKey) => ipcRenderer.invoke("standard:exportWorkbook", versionKey),
  exportProjectProfile: (projectName, options) =>
    ipcRenderer.invoke("projects:exportProfile", projectName, options),
  chooseProjectsRoot: () => ipcRenderer.invoke("settings:chooseRoot"),
  updateFavoriteProjects: (favoriteProjects) => ipcRenderer.invoke("settings:updateFavorites", favoriteProjects),
  updateCompactMode: (compactMode) => ipcRenderer.invoke("settings:updateCompactMode", compactMode),
  updateDecodingTemplates: (decodingTemplates) => ipcRenderer.invoke("settings:updateDecodingTemplates", decodingTemplates),
  listProjects: () => ipcRenderer.invoke("projects:list"),
  scanProject: (projectName) => ipcRenderer.invoke("projects:scan", projectName),
  getDecodingDictionary: () => ipcRenderer.invoke("decoding:getDictionary"),
  chooseDirectory: (title) => ipcRenderer.invoke("dialog:chooseDirectory", title),
  exportInvalidFilesReport: (files) => ipcRenderer.invoke("report:exportInvalidFiles", files),
  exportMissingHumanLabelsWorkbook: () => ipcRenderer.invoke("report:exportMissingHumanLabels"),
  logSearchAnalyticsEvent: (event) => ipcRenderer.invoke("analytics:log", event),
  listNamingFiles: (folderPath) => ipcRenderer.invoke("naming:listFiles", folderPath),
  copyNamingFiles: (items) => ipcRenderer.invoke("naming:copyFiles", items),
  openFile: (targetPath) => ipcRenderer.invoke("shell:openFile", targetPath),
  openFolder: (targetPath) => ipcRenderer.invoke("shell:openFolder", targetPath),
  openProjectFile: (targetPath) => ipcRenderer.invoke("shell:openProjectFile", targetPath),
  showProjectItemInFolder: (targetPath) => ipcRenderer.invoke("shell:showProjectItemInFolder", targetPath),
  getPathForDroppedFile: (file) => webUtils.getPathForFile(file),
});
