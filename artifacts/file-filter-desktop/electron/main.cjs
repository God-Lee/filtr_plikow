const { app, BrowserWindow } = require("electron");
const { registerIpcHandlers } = require("./services/ipc.cjs");
const { createWindow } = require("./services/window.cjs");

const APP_ID = "pl.goodlewski.znajdek";
const APP_NAME = "Znajdek";

if (process.platform === "win32") {
  app.setAppUserModelId(APP_ID);
}

app.setName(APP_NAME);
registerIpcHandlers();

app.whenReady().then(() => {
  createWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});
