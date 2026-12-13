import { contextBridge, ipcRenderer } from "electron";
import type { LearnerBridge } from "../shared/learner-coach.js";

function subscribe<T>(channel: string, listener: (value: T) => void): () => void {
  const receive = (_event: Electron.IpcRendererEvent, value: T) => listener(value);
  ipcRenderer.on(channel, receive);
  return () => { ipcRenderer.off(channel, receive); };
}

const learner: LearnerBridge = {
  load: () => ipcRenderer.invoke("learner:load"),
  adjust: change => ipcRenderer.invoke("learner:adjust",change),
  ask: text => ipcRenderer.invoke("learner:ask", text),
  cancel: () => ipcRenderer.invoke("learner:cancel"),
  reportView: report => ipcRenderer.invoke("studio:report-view", report),
  subscribePreview: listener => subscribe("learner:preview",listener),
  reportPreview: result => ipcRenderer.invoke("learner:preview-result",result),
  subscribeScene: listener => subscribe("studio:committed", listener),
  subscribeState: listener => subscribe("learner:state", listener),
};

contextBridge.exposeInMainWorld("axiomLearner", learner);
