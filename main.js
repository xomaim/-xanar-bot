const { app, BrowserWindow, safeStorage, shell, Menu, ipcMain } = require("electron");
const fs = require("fs");
const path = require("path");
const { createServer } = require("./server");
const keyFile = () => path.join(app.getPath("userData"), "nvidia.key");
function loadKey() {
  try { const raw = fs.readFileSync(keyFile()); return safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(raw) : raw.toString("utf8"); }
  catch { return ""; }
}
function saveKey(value) {
  if (!value) { try { fs.unlinkSync(keyFile()); } catch {} return; }
  fs.writeFileSync(keyFile(), safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(value) : Buffer.from(value));
}
let apiKey = "";
let win;
let server;
function resizeToApp() {
  if (!win || win.isDestroyed()) return;
  win.setResizable(true);
  win.setMinimumSize(720, 480);
  win.setSize(1180, 760);
  win.center();
}
function registerControls() {
  ipcMain.on("xanar:minimize", () => { if (win && !win.isDestroyed()) win.minimize(); });
  ipcMain.on("xanar:maximize", () => { if (!win || win.isDestroyed()) return; if (win.isMaximized()) win.unmaximize(); else win.maximize(); });
  ipcMain.on("xanar:close", () => { if (win && !win.isDestroyed()) win.close(); });
  ipcMain.on("xanar:enter-app", resizeToApp);
}
function start() {
  apiKey = process.env.NVIDIA_API_KEY || loadKey();
  server = createServer({ getKey: () => apiKey, setKey: (value) => { apiKey = value; saveKey(value); } });
  server.listen(32147, "127.0.0.1", () => {
    const port = server.address().port;
    Menu.setApplicationMenu(null);
    win = new BrowserWindow({
      width: 663, height: 379, minWidth: 663, minHeight: 379, resizable: false,
      frame: false, backgroundColor: "#000000", title: "Xanardevbuild",
      icon: path.join(__dirname, "build", "icon.ico"),
      webPreferences: { preload: path.join(__dirname, "preload.js"), contextIsolation: true, nodeIntegration: false, sandbox: true }
    });
    win.loadURL("http://127.0.0.1:" + port + "/");
    win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: "deny" }; });
    win.webContents.on("will-navigate", (event, url) => {
      if (!url.startsWith("http://127.0.0.1:" + port)) { event.preventDefault(); shell.openExternal(url); }
    });
    win.on("closed", () => { win = null; });
  });
  app.on("window-all-closed", () => { if (server) server.close(); app.quit(); });
}
if (!app.requestSingleInstanceLock()) app.quit();
else { registerControls(); app.on("second-instance", () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } }); app.whenReady().then(start); }
