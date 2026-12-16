import { createReadStream } from 'node:fs'
import { readFile, stat } from 'node:fs/promises'
import { readFileRange, closeSlideFiles, createSlideUrls, parseRange } from '../shared/slide-files'
import type { Stats } from 'node:fs'
import { createServer } from 'node:http'
import type { IncomingMessage, Server, ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { basename, posix as pathPosix } from 'node:path'
import {
  ZIP_STORED,
  getStoredZipEntryFileRange,
  getZipEntryInfo,
  parseZipEntrySource,
  readStoredZipEntryRange,
} from '../main/zip-source'

const MAX_FULL_FILE_BYTES = 16 * 1024 * 1024
const sources = createSlideUrls()

function displayNameFromSource(source: string): string {
  const zipSource = parseZipEntrySource(source)
  return zipSource ? pathPosix.basename(zipSource.entryName) : basename(source)
}

function send(res: ServerResponse, status: number, headers: Record<string, string>, body?: Buffer | string) {
  res.writeHead(status, {
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'GET, HEAD, OPTIONS',
    'access-control-allow-headers': 'range, content-type',
    'cache-control': 'no-store',
    ...headers,
  })
  if (body === undefined) {
    res.end()
    return
  }
  res.end(body)
}

function sendInvalidRange(res: ServerResponse, fileSize: number, sendBody: boolean) {
  send(res, 416, {
    'content-type': 'text/plain',
    'content-range': `bytes */${fileSize}`,
    'accept-ranges': 'bytes',
  }, sendBody ? 'Requested range not satisfiable' : undefined)
}

function sendFileStream(
  res: ServerResponse,
  headers: Record<string, string>,
  source: string,
  range?: { start: number, end: number },
  status = 200,
) {
  const stream = createReadStream(source, range)
  stream.once('error', (error) => {
    if (!res.headersSent) {
      send(res, 500, { 'content-type': 'text/plain' }, String(error))
      return
    }
    res.destroy(error)
  })
  res.once('close', () => stream.destroy())
  res.writeHead(status, {
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'GET, HEAD, OPTIONS',
    'access-control-allow-headers': 'range, content-type',
    'cache-control': 'no-store',
    ...headers,
  })
  stream.pipe(res)
}

async function sendCachedFileStream(
  res: ServerResponse,
  headers: Record<string, string>,
  source: string,
  fileStat: Stats,
  range: { start: number, end: number },
  status = 200,
) {
  if (range.end - range.start + 1 > MAX_FULL_FILE_BYTES) {
    sendFileStream(res, headers, source, range, status)
    return
  }
  const data = await readFileRange(source, fileStat, range.start, range.end)
  send(res, status, headers, data)
}

function sourceFromRequest(req: IncomingMessage): string | null {
  const url = new URL(req.url || '/', 'http://127.0.0.1')
  const prefix = '/wsi/'
  if (!url.pathname.startsWith(prefix)) {
    return null
  }
  const id = url.pathname.slice(prefix.length)
  return id ? sources.lookup(id) ?? null : null
}

async function serveSource(req: IncomingMessage, res: ServerResponse, source: string) {
  const sendBody = req.method !== 'HEAD'
  const zipSource = parseZipEntrySource(source)

  if (zipSource) {
    const zipStat = await stat(zipSource.zipPath)
    const entry = await getZipEntryInfo(zipSource.zipPath, zipSource.entryName)
    if (!entry) {
      send(res, 404, { 'content-type': 'text/plain' }, sendBody ? 'ZIP entry not found' : undefined)
      return
    }
    if (entry.encrypted || entry.compressionMethod !== ZIP_STORED) {
      send(res, 415, { 'content-type': 'text/plain' }, sendBody ? 'ZIP slide entry is not stored/plain' : undefined)
      return
    }

    const fileSize = entry.uncompressedSize
    if (!sendBody) {
      send(res, 200, {
        'content-length': String(fileSize),
        'content-type': 'application/octet-stream',
        'accept-ranges': 'bytes',
      })
      return
    }
    const range = parseRange(req.headers.range, fileSize)
    if (range.kind === 'invalid') {
      sendInvalidRange(res, fileSize, sendBody)
      return
    }
    if (range.kind === 'missing') {
      if (fileSize > MAX_FULL_FILE_BYTES) {
        const fileRange = await getStoredZipEntryFileRange(zipSource.zipPath, zipSource.entryName)
        await sendCachedFileStream(res, {
          'content-length': String(fileSize),
          'content-type': 'application/octet-stream',
          'accept-ranges': 'bytes',
        }, zipSource.zipPath, zipStat, { start: fileRange.start, end: fileRange.end })
        return
      }
      const data = sendBody
        ? await readStoredZipEntryRange(zipSource.zipPath, zipSource.entryName, 0, fileSize - 1)
        : undefined
      send(res, 200, {
        'content-length': String(fileSize),
        'content-type': 'application/octet-stream',
        'accept-ranges': 'bytes',
      }, data)
      return
    }

    const { start, end } = range
    const fileRange = await getStoredZipEntryFileRange(zipSource.zipPath, zipSource.entryName)
    await sendCachedFileStream(res, {
      'content-type': 'application/octet-stream',
      'content-length': String(end - start + 1),
      'content-range': `bytes ${start}-${end}/${fileSize}`,
      'accept-ranges': 'bytes',
    }, zipSource.zipPath, zipStat, { start: fileRange.start + start, end: fileRange.start + end }, 206)
    return
  }

  const fileStat = await stat(source)
  if (!fileStat.isFile()) {
    send(res, 400, { 'content-type': 'text/plain' }, sendBody ? 'Not a file' : undefined)
    return
  }

  const fileSize = fileStat.size
  if (!sendBody) {
    send(res, 200, {
      'content-length': String(fileSize),
      'content-type': 'application/octet-stream',
      'accept-ranges': 'bytes',
    })
    return
  }
  const range = parseRange(req.headers.range, fileSize)
  if (range.kind === 'invalid') {
    sendInvalidRange(res, fileSize, sendBody)
    return
  }
  if (range.kind === 'missing') {
    if (fileSize > MAX_FULL_FILE_BYTES) {
      sendFileStream(res, {
        'content-length': String(fileSize),
        'content-type': 'application/octet-stream',
        'accept-ranges': 'bytes',
      }, source)
      return
    }
    const data = sendBody ? await readFile(source) : undefined
    send(res, 200, {
      'content-length': String(fileSize),
      'content-type': 'application/octet-stream',
      'accept-ranges': 'bytes',
    }, data)
    return
  }

  const { start, end } = range
  const len = end - start + 1
  await sendCachedFileStream(res, {
    'content-type': 'application/octet-stream',
    'content-length': String(len),
    'content-range': `bytes ${start}-${end}/${fileSize}`,
    'accept-ranges': 'bytes',
  }, source, fileStat, { start, end }, 206)
}

export async function startWsiHttpServer(): Promise<{ baseUrl: string, close: () => void }> {
  const server: Server = createServer((req, res) => {
    // OpenSlide checks Accept-Ranges on HEAD before choosing lazy 1 MiB reads.
    res.setHeader('access-control-expose-headers', 'Accept-Ranges, Content-Range')
    void (async () => {
      if (req.method === 'OPTIONS') {
        send(res, 204, {})
        return
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        send(res, 405, { 'content-type': 'text/plain' }, 'Method not allowed')
        return
      }
      const source = sourceFromRequest(req)
      if (!source) {
        send(res, 404, { 'content-type': 'text/plain' }, 'Not found')
        return
      }
      await serveSource(req, res, source)
    })().catch((error) => {
      const status = error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT' ? 404 : 500
      send(res, status, { 'content-type': 'text/plain' }, String(error))
    })
  })

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => {
      server.off('error', reject)
      resolve()
    })
  })
  const address = server.address() as AddressInfo
  return {
    baseUrl: `http://127.0.0.1:${address.port}`,
    close: () => {
      server.close()
      sources.clear()
      void closeSlideFiles()
    },
  }
}

export function toWsiHttpUrl(absoluteFilePath: string, baseUrl: string): string {
  const name = encodeURIComponent(displayNameFromSource(absoluteFilePath))
  return `${baseUrl}/wsi/${sources.issue(absoluteFilePath)}?name=${name}`
}
