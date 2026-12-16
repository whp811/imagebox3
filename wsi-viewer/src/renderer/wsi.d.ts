import type { PickSlidesFolderResult, ScannedSlide, SlidesInfo } from '../shared/types'

export {}

declare global {
  interface Window {
    wsiApi: {
      platform: string
      windowControls?: {
        minimize(): void
        toggleMaximize(): void
        close(): void
        onMaximized(update: (maximized: boolean) => void): () => void
      }
      getInfo: () => Promise<SlidesInfo>
      rescan: () => Promise<ScannedSlide[]>
      pickSlidesFolder: () => Promise<PickSlidesFolderResult>
      pathToWsiUrl: (absolutePath: string) => Promise<string>
      embeddedLabelThumbnail: (absolutePath: string) => Promise<string | null>
    }
  }
}
