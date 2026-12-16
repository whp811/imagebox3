import type { Stats } from 'node:fs'
import { open, type FileHandle } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'

const MAX_OPEN_FILES = 16
type CachedFile = {
  handle: Promise<FileHandle>
  size: number
  mtimeMs: number
  inUse: number
  retired: boolean
}

const openFiles = new Map<string, CachedFile>()

function retire(file: CachedFile) {
  file.retired = true
  if (!file.inUse) return file.handle.then(handle => handle.close()).catch(() => {})
}

export async function closeSlideFiles() {
  const closing = Array.from(openFiles.values(), retire)
  openFiles.clear()
  await Promise.all(closing)
}

async function acquireCachedFile(path: string, stat: Stats) {
  let entry = openFiles.get(path)
  openFiles.delete(path)
  if (!entry || entry.size !== stat.size || entry.mtimeMs !== stat.mtimeMs) {
    if (entry) void retire(entry)
    entry = { handle: open(path, 'r'), size: stat.size, mtimeMs: stat.mtimeMs, inUse: 0, retired: false }
  }
  // Publish the pending open before awaiting it so concurrent tile reads share one handle.
  openFiles.set(path, entry)
  entry.inUse++
  if (openFiles.size > MAX_OPEN_FILES) {
    const oldest = openFiles.keys().next().value!
    void retire(openFiles.get(oldest)!)
    openFiles.delete(oldest)
  }
  const file = entry
  try {
    const handle = await file.handle
    return {
      handle,
      release() {
        if (--file.inUse === 0 && file.retired) void handle.close().catch(() => {})
      },
    }
  } catch (error) {
    if (openFiles.get(path) === file) openFiles.delete(path)
    throw error
  }
}

export async function readFileRange(path: string, stat: Stats, start: number, end: number) {
  const file = await acquireCachedFile(path, stat)
  try {
    const data = Buffer.alloc(end - start + 1)
    let offset = 0
    while (offset < data.length) {
      const { bytesRead } = await file.handle.read(data, offset, data.length - offset, start + offset)
      if (!bytesRead) throw new Error('Unexpected end of slide')
      offset += bytesRead
    }
    return data
  } finally {
    file.release()
  }
}

// Give the renderer opaque, short-lived references to slides opened in this session.
export function createSlideUrls() {
  const sources = new Map<string, string>()
  return {
    issue(source: string) {
      const id = randomUUID()
      sources.set(id, source)
      if (sources.size > 32) sources.delete(sources.keys().next().value!)
      return id
    },
    lookup: (id: string) => sources.get(id),
    clear: () => sources.clear(),
  }
}

type RangeParseResult =
  | { kind: 'missing' }
  | { kind: 'invalid' }
  | { kind: 'range', start: number, end: number }

export function parseRange(rangeHeader: string | null | undefined, size: number): RangeParseResult {
  if (!rangeHeader) return { kind: 'missing' }
  const m = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim())
  if (!m || (m[1] === '' && m[2] === '')) return { kind: 'invalid' }
  let start = m[1] ? Number.parseInt(m[1], 10) : 0
  let end = m[2] ? Number.parseInt(m[2], 10) : size - 1
  if (m[1] === '' && m[2] !== '') {
    const suffix = Number.parseInt(m[2], 10)
    if (suffix <= 0) return { kind: 'invalid' }
    start = Math.max(0, size - suffix)
    end = size - 1
  }
  if (end >= size) end = size - 1
  if (start < 0 || start >= size || start > end) return { kind: 'invalid' }
  return { kind: 'range', start, end }
}
