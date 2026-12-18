// Electron entry: runs the local server in-process and shows it in a native window.
const { app, BrowserWindow, safeStorage, shell, Menu } = require("electron");
const fs = require("fs");
const path = require("path");
const { createServer } = require("./server");

const keyFile = () => path.join(app.getPath("userData"), "nvidia.key");

// The API key is stored encrypted with the OS keychain (DPAPI / Keychain / libsecret).
function loadKey() {
  try {
    const raw = fs.readFileSync(keyFile());
    return safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(raw) : raw.toString("utf8");
  } catch { return ""; }
}
function saveKey(k) {
  if (!k) { try { fs.unlinkSync(keyFile()); } catch {} return; }
  fs.writeFileSync(keyFile(), safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(k) : Buffer.from(k));
}

let key = "";
let win;

function start() {
  key = process.env.NVIDIA_API_KEY || loadKey();
  const server = createServer({ getKey: () => key, setKey: (k) => { key = k; saveKey(k); } });
  server.listen(0, "127.0.0.1", () => {
    const port = server.address().port;
    Menu.setApplicationMenu(null);
    win = new BrowserWindow({
      width: 1180, height: 760, minWidth: 720, minHeight: 480,
      backgroundColor: "#0b0c0f", title: "Xanardevbuild",
      icon: path.join(__dirname, "build", "icon.ico"), autoHideMenuBar: true,
      webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
    });
    win.loadURL(`http://127.0.0.1:${port}/`);
    // Links open in the real browser, never inside the app window.
    win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: "deny" }; });
    win.webContents.on("will-navigate", (e, url) => {
      if (!url.startsWith(`http://127.0.0.1:${port}`)) { e.preventDefault(); shell.openExternal(url); }
    });
  });
  app.on("window-all-closed", () => { server.close(); app.quit(); });
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.whenReady().then(start);
}
