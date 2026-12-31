const { contextBridge, ipcRenderer } = require("electron");

// Only the PC shell exposes this bridge; the Android/browser build falls back
// to the GitHub link banner inside renderer.js.
contextBridge.exposeInMainWorld("kisUpdater", {
  check: () => ipcRenderer.invoke("update:check"),
  download: (payload) => ipcRenderer.invoke("update:download", payload),
  install: () => ipcRenderer.invoke("update:install"),
  onProgress: (callback) => {
    const listener = (_event, data) => callback(data);
    ipcRenderer.on("update:progress", listener);
    return () => ipcRenderer.removeListener("update:progress", listener);
  },
});
