import { createReadStream } from 'node:fs'
import { readFile, stat } from 'node:fs/promises'
import { createSlideUrls, parseRange, readFileRange } from '../shared/slide-files'
import { basename, posix as pathPosix } from 'node:path'
import { Readable } from 'node:stream'
import { protocol, session } from 'electron'
import {
  ZIP_STORED,
  getStoredZipEntryFileRange,
  getZipEntryInfo,
  parseZipEntrySource,
  readStoredZipEntryRange,
} from './zip-source'

const SCHEME = 'wsi'
const PRIVILEGED = [
  { scheme: SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } },
]
const MAX_FULL_FILE_BYTES = 16 * 1024 * 1024

const sources = createSlideUrls()

function pathFromRequestUrl(requestUrl: string) {
  return sources.lookup(new URL(requestUrl).pathname.slice(1))
}

function displayNameFromSource(source: string): string {
  const zipSource = parseZipEntrySource(source)
  return zipSource ? pathPosix.basename(zipSource.entryName) : basename(source)
}

function streamBody(path: string, range?: { start: number, end: number }): BodyInit {
  return Readable.toWeb(createReadStream(path, range)) as unknown as BodyInit
}

function invalidRangeResponse(fileSize: number): Response {
  return new Response('Requested range not satisfiable', {
    status: 416,
    headers: {
      'content-type': 'text/plain',
      'content-range': `bytes */${fileSize}`,
      'accept-ranges': 'bytes',
      'access-control-allow-origin': '*',
    },
  })
}

export function registerWsiSchemesEarly() {
  protocol.registerSchemesAsPrivileged(PRIVILEGED)
}

/**
 * Serves file bytes; OpenSlide WASM uses fetch+Range on wsi:// URL.
 * Call in app.whenReady().
 */
export function registerWsiFileHandler() {
  session.fromPartition('wsi-viewer', { cache: false }).protocol.handle(SCHEME, async (request) => {
    if (request.method === 'HEAD') {
      const abs = pathFromRequestUrl(request.url)
      if (!abs) return new Response(null, { status: 400 })
      const zipSource = parseZipEntrySource(abs)
      if (zipSource) {
        const entry = await getZipEntryInfo(zipSource.zipPath, zipSource.entryName)
        if (!entry) return new Response(null, { status: 404 })
        if (entry.encrypted || entry.compressionMethod !== ZIP_STORED) {
          return new Response(null, {
            status: 415,
            headers: {
              'content-type': 'text/plain',
              'access-control-allow-origin': '*',
            },
          })
        }
        return new Response(null, {
          status: 200,
          headers: {
            'content-length': String(entry.uncompressedSize),
            'access-control-expose-headers': 'Accept-Ranges, Content-Range',
            'content-type': 'application/octet-stream',
            'accept-ranges': 'bytes',
            'access-control-allow-origin': '*',
          },
        })
      }
      const st = await stat(abs)
      if (!st.isFile()) return new Response(null, { status: 400 })
      return new Response(null, {
        status: 200,
        headers: {
          'content-length': String(st.size),
          'access-control-expose-headers': 'Accept-Ranges, Content-Range',
          'content-type': 'application/octet-stream',
          'accept-ranges': 'bytes',
          'access-control-allow-origin': '*',
        },
      })
    }
    if (request.method !== 'GET') {
      return new Response('Method not allowed', { status: 405 })
    }
    const abs = pathFromRequestUrl(request.url)
    if (!abs) {
      return new Response('Bad wsi:// URL', { status: 400 })
    }
    const zipSource = parseZipEntrySource(abs)
    if (zipSource) {
      const entry = await getZipEntryInfo(zipSource.zipPath, zipSource.entryName)
      if (!entry) {
        return new Response('ZIP entry not found', { status: 404 })
      }
      if (entry.encrypted) {
        return new Response('ZIP slide entry is encrypted', { status: 415 })
      }
      if (entry.compressionMethod !== ZIP_STORED) {
        return new Response('ZIP slide entry is compressed; rebuild the ZIP with store/no-compression mode', { status: 415 })
      }

      const fileSize = entry.uncompressedSize
      const r = request.headers.get('range')
      const pr = parseRange(r, fileSize)
      if (pr.kind === 'invalid') {
        return invalidRangeResponse(fileSize)
      }
      if (pr.kind === 'missing') {
        if (fileSize > MAX_FULL_FILE_BYTES) {
          const fileRange = await getStoredZipEntryFileRange(zipSource.zipPath, zipSource.entryName)
          return new Response(streamBody(zipSource.zipPath, { start: fileRange.start, end: fileRange.end }), {
            status: 200,
            headers: {
              'content-length': String(fileSize),
              'content-type': 'application/octet-stream',
              'accept-ranges': 'bytes',
              'access-control-allow-origin': '*',
            },
          })
        }
        const data = await readStoredZipEntryRange(zipSource.zipPath, zipSource.entryName, 0, fileSize - 1)
        return new Response(new Uint8Array(data), {
          status: 200,
          headers: {
            'content-length': String(data.length),
            'content-type': 'application/octet-stream',
            'accept-ranges': 'bytes',
            'access-control-allow-origin': '*',
          },
        })
      }
      const { start, end } = pr
      const range = await getStoredZipEntryFileRange(zipSource.zipPath, zipSource.entryName)
      const length = end - start + 1
      const body = length > MAX_FULL_FILE_BYTES
        ? streamBody(zipSource.zipPath, { start: range.start + start, end: range.start + end })
        : await readFileRange(zipSource.zipPath, await stat(zipSource.zipPath), range.start + start, range.start + end)
      return new Response(body, {
        status: 206,
        headers: {
          'content-type': 'application/octet-stream',
          'content-length': String(length),
          'content-range': `bytes ${start}-${end}/${fileSize}`,
          'accept-ranges': 'bytes',
          'access-control-allow-origin': '*',
        },
      })
    }
    const st = await stat(abs)
    if (!st.isFile()) {
      return new Response('Not a file', { status: 400 })
    }
    const fileSize = st.size
    const r = request.headers.get('range')
    const pr = parseRange(r, fileSize)
    if (pr.kind === 'invalid') {
      return invalidRangeResponse(fileSize)
    }
    if (pr.kind === 'missing') {
      if (fileSize > MAX_FULL_FILE_BYTES) {
        return new Response(streamBody(abs), {
          status: 200,
          headers: {
            'content-length': String(fileSize),
            'content-type': 'application/octet-stream',
            'accept-ranges': 'bytes',
            'access-control-allow-origin': '*',
          },
        })
      }
      const data = await readFile(abs)
      return new Response(data, {
        status: 200,
        headers: {
          'content-length': String(data.length),
          'content-type': 'application/octet-stream',
          'accept-ranges': 'bytes',
          'access-control-allow-origin': '*',
        },
      })
    }
    const { start, end } = pr
    const len = end - start + 1
    const body = len > MAX_FULL_FILE_BYTES
      ? streamBody(abs, { start, end })
      : await readFileRange(abs, st, start, end)
    return new Response(body, {
      status: 206,
      headers: {
        'content-type': 'application/octet-stream',
        'content-length': String(len),
        'content-range': `bytes ${start}-${end}/${fileSize}`,
        'accept-ranges': 'bytes',
        'access-control-allow-origin': '*',
      },
    })
  })
}

export function toWsiUrl(absoluteFilePath: string): string {
  const name = encodeURIComponent(displayNameFromSource(absoluteFilePath))
  return `${SCHEME}://local/${sources.issue(absoluteFilePath)}?name=${name}`
}
