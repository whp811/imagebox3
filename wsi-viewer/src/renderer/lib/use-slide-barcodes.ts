import { useEffect, useMemo, useState } from 'react'
import type { ScannedSlide } from '../../shared/types'

export function useSlideBarcodes(slides: ScannedSlide[], thumbs: Record<string, string | null>) {
  const [results, setResults] = useState(new Map<string, string | undefined>())

  const labels = useMemo(() => {
    // A shared folder thumbnail cannot identify a particular slide.
    const unique = new Map<string, string | undefined>()
    for (const slide of slides) {
      const image = slide.thumbnailDataUrl || thumbs[slide.id]
      if (image) unique.set(image, unique.has(image) || slide.specimenId ? undefined : slide.id)
    }
    return [...unique].filter((entry): entry is [string, string] => !!entry[1])
  }, [slides, thumbs])

  useEffect(() => {
    const pending: string[] = []
    const next = new Map<string, string | undefined>()
    for (const [image] of labels) {
      if (results.has(image)) next.set(image, results.get(image))
      else pending.push(image)
    }
    if (!pending.length) {
      if (next.size !== results.size) setResults(next)
      return
    }
    // Decode one small label at a time off the UI thread, never the whole slide.
    const worker = new Worker(new URL('./label-barcode.worker.ts', import.meta.url), { type: 'module' })
    let index = 0
    worker.onmessage = ({ data }: MessageEvent<string | undefined>) => {
      next.set(pending[index], data)
      if (++index < pending.length) worker.postMessage(pending[index])
      else {
        worker.terminate()
        setResults(next)
      }
    }
    worker.onerror = () => worker.terminate()
    worker.postMessage(pending[0])
    return () => worker.terminate()
  }, [labels, results])

  return useMemo(() => new Map(labels.map(([image, id]) => [id, results.get(image)])), [labels, results])
}
