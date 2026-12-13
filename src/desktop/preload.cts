import { contextBridge, ipcRenderer } from "electron";
import type { AxiomBridge, SessionView } from "../shared/contracts.js";

const axiom: AxiomBridge = {
  load: () => ipcRenderer.invoke("axiom:load"),
  send: text => ipcRenderer.invoke("axiom:send", text),
  cancel: () => ipcRenderer.invoke("axiom:cancel"),
  setDistance: distanceM => ipcRenderer.invoke("axiom:distance", distanceM),
  subscribe(listener) {
    const receive = (_event: Electron.IpcRendererEvent, state: SessionView) => listener(state);
    ipcRenderer.on("axiom:state", receive);
    return () => { ipcRenderer.off("axiom:state", receive); };
  },
};

contextBridge.exposeInMainWorld("axiom", axiom);
