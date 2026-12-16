import { contextBridge, ipcRenderer } from 'electron'
import type { PickSlidesFolderResult, ScannedSlide, SlidesInfo } from '../shared/types'

contextBridge.exposeInMainWorld('wsiApi', {
  platform: process.platform,
  windowControls: process.platform === 'win32' ? {
    minimize: () => ipcRenderer.send('window:minimize'),
    toggleMaximize: () => ipcRenderer.send('window:toggle-maximize'),
    close: () => ipcRenderer.send('window:close'),
    onMaximized: (update: (maximized: boolean) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, maximized: boolean) => update(maximized)
      ipcRenderer.on('window:maximized', listener)
      ipcRenderer.send('window:query')
      return () => { ipcRenderer.off('window:maximized', listener) }
    },
  } : undefined,
  getInfo: () => ipcRenderer.invoke('slides:getInfo') as Promise<SlidesInfo>,
  rescan: () => ipcRenderer.invoke('slides:rescan') as Promise<ScannedSlide[]>,
  pickSlidesFolder: () =>
    ipcRenderer.invoke('slides:pickSlidesFolder') as Promise<PickSlidesFolderResult>,
  pathToWsiUrl: (absolutePath: string) => ipcRenderer.invoke('wsi:pathToUrl', { absolutePath }) as Promise<string>,
  embeddedLabelThumbnail: (absolutePath: string) => ipcRenderer.invoke('wsi:embeddedLabelThumbnail', { absolutePath }) as Promise<string | null>,
})
