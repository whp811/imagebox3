import { app, BrowserWindow, dialog, ipcMain } from 'electron'
import { mkdirSync } from 'node:fs'
import { closeSlideFiles } from '../shared/slide-files'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { clearSessionCacheRoot, getCacheRootDir } from './cache-root'
import { registerWsiFileHandler, registerWsiSchemesEarly, toWsiUrl } from './wsi-protocol'
import {
  ensureSlidesDir,
  getApplicationRootDir,
  getSlidesRootPath,
  setSlidesRootSessionOverride,
} from './slides-root'
import { scanForSlides } from './scan-slides'
import { materializeZipEntrySourceForViewing } from './zip-source'
import { readEmbeddedLabelThumbnailDataUrl } from './embedded-label-thumbnail'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

// Set both paths before Chromium initializes its default session.
const data = getCacheRootDir(getApplicationRootDir())
// Chromium keeps its own files locked until process exit. Separate them from
// temporary slide data so the latter can be deleted on normal shutdown.
const profile = join(dirname(data), 'electron-profile')
mkdirSync(profile, { recursive: true })
app.setPath('userData', profile)
app.setPath('sessionData', profile)
app.commandLine.appendSwitch('disable-http-cache')
registerWsiSchemesEarly()

function createWindow() {
  const titleBarOptions =
    process.platform === 'darwin'
      ? {
          titleBarStyle: 'hiddenInset' as const,
          trafficLightPosition: { x: 16, y: 16 },
        }
      : process.platform === 'win32'
        ? { frame: false }
        : {}

  const preloadPath = join(__dirname, '../preload/index.mjs')
  const mainWindow = new BrowserWindow({
    width: 1280,
    height: 860,
    show: true,
    title: 'WSI Hive',
    ...titleBarOptions,
    webPreferences: {
      partition: 'wsi-viewer', // In-memory session, including viewer local storage.
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
      sandbox: false,
      preload: preloadPath,
    },
  })
  if (process.platform === 'win32') {
    // Scope the caption actions to the window that owns this renderer.
    const contents = mainWindow.webContents
    const syncMaximized = () => {
      if (!contents.isDestroyed()) contents.send('window:maximized', mainWindow.isMaximized())
    }
    mainWindow.on('maximize', syncMaximized)
    mainWindow.on('unmaximize', syncMaximized)
    mainWindow.on('restore', syncMaximized)
    contents.ipc.on('window:query', syncMaximized)
    contents.ipc.on('window:minimize', () => mainWindow.minimize())
    contents.ipc.on('window:toggle-maximize', () => {
      if (mainWindow.isMaximized()) mainWindow.unmaximize()
      else mainWindow.maximize()
    })
    contents.ipc.on('window:close', () => mainWindow.close())
  }
  const rendererDevUrl = process.env.ELECTRON_RENDERER_URL
  if (!app.isPackaged && rendererDevUrl) {
    mainWindow.webContents.on('console-message', (_event, level, message, line, sourceId) => {
      console.log(`[renderer:${level}] ${message} (${sourceId}:${line})`)
    })
    mainWindow.loadURL(rendererDevUrl)
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))

  mainWindow.on('closed', () => {
    setSlidesRootSessionOverride(null)
  })
}

app.whenReady().then(() => {
  registerWsiFileHandler()
  ensureSlidesDir()
  createWindow()

  ipcMain.handle('slides:getInfo', () => {
    return {
      applicationRoot: getApplicationRootDir(),
      slidesRoot: getSlidesRootPath(),
    }
  })
  ipcMain.handle('slides:rescan', async () => {
    return scanForSlides(ensureSlidesDir(), { labelThumbnailCacheRoot: data })
  })
  ipcMain.handle('slides:pickSlidesFolder', async (event) => {
    const win = BrowserWindow.fromWebContents(event.sender)
    const { canceled, filePaths } = win
      ? await dialog.showOpenDialog(win, {
          properties: ['openDirectory'],
          title: 'Select folder to scan for slides',
        })
      : await dialog.showOpenDialog({
          properties: ['openDirectory'],
          title: 'Select folder to scan for slides',
        })
    if (canceled || !filePaths[0]) {
      return { cancelled: true as const }
    }
    setSlidesRootSessionOverride(filePaths[0])
    return {
      cancelled: false as const,
      info: {
        applicationRoot: getApplicationRootDir(),
        slidesRoot: getSlidesRootPath(),
      },
    }
  })
  ipcMain.handle('wsi:pathToUrl', async (_e, { absolutePath }: { absolutePath: string }) => {
    const source = await materializeZipEntrySourceForViewing(absolutePath, data)
    return toWsiUrl(source)
  })
  ipcMain.handle('wsi:embeddedLabelThumbnail', async (_e, { absolutePath }: { absolutePath: string }) => {
    return (await readEmbeddedLabelThumbnailDataUrl(absolutePath, data)) || null
  })
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

app.once('will-quit', (event) => {
  event.preventDefault()
  setSlidesRootSessionOverride(null)
  void closeSlideFiles().finally(() => {
    clearSessionCacheRoot()
    app.quit()
  })
})

export {}
