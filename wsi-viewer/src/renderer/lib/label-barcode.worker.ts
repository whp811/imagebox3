import { prepareZXingModule, readBarcodes } from 'zxing-wasm/reader'
import readerUrl from 'zxing-wasm/reader/zxing_reader.wasm?url'

// Use the bundled decoder so labels stay on the device.
prepareZXingModule({ overrides: { locateFile: () => readerUrl } })

self.onmessage = async ({ data }: MessageEvent<string>) => {
  let id: string | undefined
  try {
    const bytes = Uint8Array.from(atob(data.slice(data.indexOf(',') + 1)), c => c.charCodeAt(0))
    const codes = await readBarcodes(bytes, { formats: ['DataMatrix', 'Code128'], maxNumberOfSymbols: 2 })
    // A second barcode makes the specimen ID ambiguous.
    if (codes.length === 1 && codes[0].isValid) {
      const text = codes[0].text.trim()
      if (/^[A-Z]\d{2}-\d{4,6}-[A-Z]\d+(?:-\d+)?$/i.test(text)) id = text
    }
  } catch {
    // Fall back to the slide metadata.
  }
  self.postMessage(id)
}
