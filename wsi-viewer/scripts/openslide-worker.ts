import type { Plugin } from 'vite'

// OpenSlide WASM 2.3.0 copies cached chunks one byte at a time.
// Patch only the known loop so newer builds can fall back to the upstream reader.
export function openslideWorker(): Plugin {
  return {
    name: 'openslide-chunk-copy',
    enforce: 'pre',
    transform(source, id) {
      if (!id.split('?')[0].replaceAll('\\', '/').endsWith('/@conflux-xyz/openslide-wasm/dist/lib.js')) return
      const byteLoop = /for \(var i = 0; i < size; i\+\+\) \{\s*buffer\[offset \+ i\] = contents\.get\(position \+ i\);\s*\}/
      if (!byteLoop.test(source) || !source.includes('this.getter(chunkNum)[chunkOffset]')) {
        this.warn('OpenSlide lazy reader changed. Using upstream byte reads.')
        return
      }
      return source.replace(byteLoop, `
        for (let copied = 0; copied < size;) {
          const pos = position + copied;
          const chunk = contents.getter(Math.floor(pos / contents.chunkSize));
          const start = pos % contents.chunkSize;
          const count = Math.min(chunk.length - start, size - copied);
          if (count <= 0) throw new Error('Truncated slide data');
          buffer.set(chunk.subarray(start, start + count), offset + copied);
          copied += count;
        }
      `)
    },
  }
}
