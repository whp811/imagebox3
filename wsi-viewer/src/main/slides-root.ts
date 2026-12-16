import { app } from 'electron'
import { existsSync, mkdirSync } from 'node:fs'
import { dirname, join, normalize, sep } from 'node:path'

// The folder selection expires when the window closes.
let slidesRootSessionOverride: string | null = null

export function setSlidesRootSessionOverride(absolutePath: string | null): void {
  slidesRootSessionOverride = absolutePath
}

// In universal bundles, Slides/ sits beside .wsi-usb/ at the drive root.
function getBundleRootIfUnderPayloadLayout(exePath: string, fallback: string): string {
  const norm = normalize(exePath)
  const m = norm.match(/^(.+)[/\\]\.wsi-usb[/\\]/i)
  if (m?.[1]) {
    let r = m[1]
    if (process.platform === 'win32' && /^[A-Za-z]:$/.test(r)) {
      r = r + sep
    }
    return r
  }
  return fallback
}

export function getApplicationRootDir(): string {
  if (process.env.WSI_DEBUG_PORTABLE) {
    return process.env.WSI_DEBUG_PORTABLE
  }
  const portable = process.env.PORTABLE_EXECUTABLE_DIR
  if (portable) return getBundleRootIfUnderPayloadLayout(portable, portable)
  if (app.isPackaged && process.platform === 'linux' && process.env.APPIMAGE) {
    const image = process.env.APPIMAGE
    return getBundleRootIfUnderPayloadLayout(image, dirname(image))
  }
  if (!app.isPackaged) {
    return process.cwd()
  }
  const exe = app.getPath('exe')
  let base: string
  if (process.platform === 'darwin') {
    // Climb out of the .app bundle from Contents/MacOS/.
    base = dirname(dirname(dirname(dirname(exe))))
  } else {
    base = dirname(exe)
  }
  return getBundleRootIfUnderPayloadLayout(exe, base)
}

export function getSlidesRootPath(): string {
  if (slidesRootSessionOverride) {
    return slidesRootSessionOverride
  }
  return join(getApplicationRootDir(), 'Slides')
}

export function ensureSlidesDir(): string {
  const p = getSlidesRootPath()
  if (!existsSync(p)) {
    try {
      mkdirSync(p, { recursive: true })
    } catch {
      // The drive may be read-only.
    }
  }
  return p
}
