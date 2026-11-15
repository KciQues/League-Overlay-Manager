import { contextBridge, ipcRenderer } from 'electron';

export interface ElectronAPI {
  getAppPath(): Promise<string>;
  selectFile(filters?: Electron.FileFilter[]): Promise<string | null>;
  getPlatform(): Promise<string>;
}

contextBridge.exposeInMainWorld('electronAPI', {
  /** Returns the path to the app's user-data directory. */
  getAppPath: (): Promise<string> => ipcRenderer.invoke('get-app-path'),

  /** Opens a native file dialog for image selection and returns the chosen path. */
  selectFile: (filters?: Electron.FileFilter[]): Promise<string | null> =>
    ipcRenderer.invoke('select-file', filters),

  /** Returns the current platform identifier (e.g. 'win32', 'darwin'). */
  getPlatform: (): Promise<string> => ipcRenderer.invoke('get-platform'),
} satisfies ElectronAPI);
