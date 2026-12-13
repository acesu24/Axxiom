import { contextBridge, ipcRenderer } from "electron";
import type { StudioBridge } from "../shared/studio.js";
import type { StudioScene } from "../shared/studio.js";

const studio: StudioBridge = {
  load: () => ipcRenderer.invoke("studio:load"),
  reportView: report => ipcRenderer.invoke("studio:report-view", report),
  subscribe: listener => {
    const handler = (_event: Electron.IpcRendererEvent, scene: StudioScene) => listener(scene);
    ipcRenderer.on("studio:committed", handler);
    return () => { ipcRenderer.removeListener("studio:committed", handler); };
  },
  apply: request => ipcRenderer.invoke("studio:apply", request),
  history: request => ipcRenderer.invoke("studio:history", request),
};

contextBridge.exposeInMainWorld("studio", studio);
