const { BrowserWindow } = require("electron");
const path = require("node:path");

const APP_NAME = "Znajdek";

function getWindowIconPath() {
  return path.join(__dirname, "..", "..", "build", "icon.ico");
}

function createWindow() {
  const mainWindow = new BrowserWindow({
    title: APP_NAME,
    width: 1560,
    height: 980,
    minWidth: 980,
    minHeight: 760,
    backgroundColor: "#f3efe5",
    autoHideMenuBar: true,
    icon: getWindowIconPath(),
    webPreferences: {
      preload: path.join(__dirname, "..", "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWindow.on("page-title-updated", (event) => {
    event.preventDefault();
    mainWindow.setTitle(APP_NAME);
  });

  const devServerUrl = process.env.VITE_DEV_SERVER_URL;
  if (devServerUrl) {
    mainWindow.loadURL(devServerUrl);
    mainWindow.webContents.openDevTools({ mode: "detach" });
    return mainWindow;
  }

  mainWindow.loadFile(path.join(__dirname, "..", "..", "dist", "index.html"));
  return mainWindow;
}

module.exports = {
  createWindow,
};
