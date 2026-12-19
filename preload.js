const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("xanarWindow", {
  minimize: () => ipcRenderer.send("xanar:minimize"),
  toggleMaximize: () => ipcRenderer.send("xanar:maximize"),
  close: () => ipcRenderer.send("xanar:close"),
  enterApp: () => ipcRenderer.send("xanar:enter-app"),
  getSystemInfo: () => ipcRenderer.invoke("xanar:system-info")
});
