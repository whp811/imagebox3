import { execFile } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'

const APP_CACHE_DIR_NAME = 'WSI Hive'
let sessionCacheRoot: string | null = null

function hostCacheRoot(): string {
  if (process.platform === 'darwin') {
    return join(homedir(), 'Library', 'Caches', APP_CACHE_DIR_NAME)
  }
  if (process.platform === 'win32') {
    const base = process.env.LOCALAPPDATA || join(homedir(), 'AppData', 'Local')
    return join(base, APP_CACHE_DIR_NAME, 'Cache')
  }
  const base = process.env.XDG_CACHE_HOME || join(homedir(), '.cache')
  return join(base, 'wsi-hive')
}

export function getCacheRootDir(applicationRoot: string): string {
  if (sessionCacheRoot) return sessionCacheRoot
  const override = process.env.WSI_HIVE_CACHE_ROOT
  const portable = resolve(applicationRoot, '.wsi-hive-data')
  const mode = process.env.WSI_HIVE_FORCE_PORTABLE_CACHE
  const roots = mode === '1' ? [portable]
    : mode === '0' ? [hostCacheRoot(), portable] : [portable, hostCacheRoot()]
  if (override) roots.unshift(resolve(override))

  for (const root of roots) {
    try {
      mkdirSync(root, { recursive: true })
      // Only the freshly created subdirectory belongs to this instance.
      sessionCacheRoot = mkdtempSync(join(root, 'session-'))
    } catch {
      continue
    }
    if (root === portable && process.platform === 'win32') {
      execFile('attrib', ['+h', portable], { windowsHide: true }, () => undefined)
    }
    return sessionCacheRoot
  }
  throw new Error('WSI Hive could not create a writable session folder.')
}

export function clearSessionCacheRoot(): void {
  if (!sessionCacheRoot) return
  const target = sessionCacheRoot
  sessionCacheRoot = null
  try {
    rmSync(target, { recursive: true, force: true, maxRetries: 2 })
  } catch {
    console.warn('WSI Hive could not fully clear its session folder.')
  }
}
