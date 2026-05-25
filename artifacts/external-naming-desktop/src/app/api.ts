import type { ExternalNamingApi } from "./types";

function unavailable() {
  return Promise.reject(new Error("Ta akcja jest dostępna tylko w aplikacji Plikonazywacz."));
}

export const externalNamingApi: ExternalNamingApi = window.externalNamingApi ?? {
  importProjectProfile: () => unavailable(),
  chooseDirectory: () => unavailable(),
  listWorkspaceFiles: () => unavailable(),
  checkExportTargets: () => unavailable(),
  exportFiles: () => unavailable(),
  loadSession: async () => null,
  saveSession: async () => false,
  clearSession: async () => false,
  onSaveSessionBeforeClose: () => () => undefined,
};
