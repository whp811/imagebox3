import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  AlertTriangle,
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  FolderOpen,
  Hand,
  LoaderCircle,
  MousePointer2,
  PanelLeft,
  RefreshCw,
  ScanSearch,
  ShieldCheck,
  X,
  ZoomIn,
} from 'lucide-react'
import uhnLabsLogoUrl from '../../start-here-assets/uhn-laboratory-medicine.svg'
import { parseSlidePackageName } from '../shared/slide-package-meta'
import type { ScannedSlide, SlidesInfo } from '../shared/types'
import { WsiOsdView } from './components/WsiOsdView'
import { WindowControls } from './components/WindowControls'
import { useSlideBarcodes } from './lib/use-slide-barcodes'
import { cn } from './lib/utils'
import {
  legalAcceptanceFresh,
  readActiveSlide,
  readSidebar,
  rememberActiveSlide,
  rememberLegalAcceptance,
  rememberSidebar,
} from './lib/session-persistence'

type AppProps = {
  /** Electrobun: full-window veil until slide viewport ready — hides empty chrome after WebContent reload. */
  electrobunSilentRecover?: boolean
}

const runtimeThumbnailStringLimit = import.meta.env.VITE_ELECTROBUN === '1' ? 24 : 120

const noticeSections = [
  {
    title: 'Personal Records Only',
    body: 'These digital images are provided to you as a courtesy for your personal records under the Personal Health Information Protection Act (PHIPA). They are not intended for independent diagnostic use.',
  },
  {
    title: 'Professional Interpretation Required',
    body: 'Pathology images are highly complex. A definitive diagnosis requires a qualified Pathologist to review the slides in the context of your full clinical history, using medically validated workstations. We strongly advise against attempting to self-diagnose.',
  },
  {
    title: 'Research Use Software',
    body: 'The OpenSlide™ and OpenSeadragon™ software provided on this drive are open-source tools intended for research and educational viewing. It is not a Health Canada-approved medical device for primary diagnosis.',
  },
  {
    title: 'Privacy Warning',
    body: 'This thumb drive contains sensitive Personal Health Information (PHI). Please store it in a secure location. If lost or stolen, UHN is not responsible for unauthorized access to the data on this physical media.',
  },
]

function capRuntimeThumbnailStrings(map: Record<string, string | null>, slides: ScannedSlide[]) {
  /** Never evict list thumbnails that still exist on the scan payload (Evidence / zip label / embedded strip at scan time). */
  const scanBackedIds = new Set(
    slides
      .filter((s) => typeof s.thumbnailDataUrl === 'string' && s.thumbnailDataUrl.length > 0)
      .map((s) => s.id),
  )
  const stringKeys = Object.keys(map).filter(
    (key) => typeof map[key] === 'string' && !scanBackedIds.has(key),
  )
  if (stringKeys.length <= runtimeThumbnailStringLimit) {
    return map
  }
  const next = { ...map }
  for (const key of stringKeys.slice(0, stringKeys.length - runtimeThumbnailStringLimit)) {
    delete next[key]
  }
  return next
}

function slideLabelLines(slide: ScannedSlide, barcode?: string) {
  const pathText = `${slide.relativeToSlides} ${slide.fileName || slide.label}`
  const packageMeta = parseSlidePackageName(pathText)
  const pathSpecimen = pathText
    .match(/([A-Z]\d{2}-\d{4,6})[_-]([A-Z])[_-]?(\d+)(?:[_-](\d+))?/i)
  const specimenFromPath = pathSpecimen
    ? `${pathSpecimen[1]}-${pathSpecimen[2].toUpperCase()}${pathSpecimen[3]}${pathSpecimen[4] ? `-${pathSpecimen[4]}` : ''}`
    : undefined
  const primary = slide.specimenId || packageMeta.specimenId || specimenFromPath || barcode || slide.label
  const secondary = packageMeta.stain || slide.stain
    || (slide.slideTitle !== primary && slide.slideTitle)
    || (slide.imageId && slide.imageId !== primary && `Image ID ${slide.imageId}`)
  return secondary ? [primary, secondary] : [primary]
}

// Native modal dialogs keep keyboard and assistive-technology focus out of the viewer.
function useViewerDialog() {
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return ref
}

function LegalClinicalNotice({
  logoUrl,
  onConfirm,
  onCancel,
}: {
  logoUrl: string
  onConfirm: () => void
  onCancel: () => void
}) {
  const [acknowledged, setAcknowledged] = useState(false)
  const dialog = useViewerDialog()

  return (
    <dialog
      ref={dialog}
      className="viewer-dialog bg-white text-[#111827]"
      onCancel={(event) => event.preventDefault()}
      aria-labelledby="legal-clinical-notice-title"
    >
      <div className="mx-auto h-screen w-full max-w-[600px]">
        <section className="flex h-full w-full flex-col overflow-y-auto border-x border-[#c5ccd9] bg-white px-6 pb-5 pt-9 sm:px-8 sm:pt-10">
          <div className="flex flex-col items-center text-center">
            <img
              src={logoUrl}
              alt="UHN Laboratory Medicine"
              className="h-auto w-[220px] max-w-full select-none"
              draggable={false}
            />
            <h1 id="legal-clinical-notice-title" tabIndex={-1} className="mt-2 text-xs uppercase text-[#536684] outline-none">
              Legal & Clinical Notice
            </h1>
          </div>

          <div className="mt-7 flex items-center gap-2 border-b border-[#f2c8c8] pb-3 text-[#c60014]">
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <h2 className="text-sm font-bold uppercase">LEGAL AND CLINICAL ACCESS WARNING</h2>
          </div>

          <div className="mt-4 border-l-4 border-[#d5001c] bg-[#eef4ff] px-5 py-5">
            <div className="space-y-4 text-[13px] leading-5 text-[#252a34]">
              {noticeSections.map((section) => (
                <section key={section.title}>
                  <h3 className="font-bold text-[#080d18]">{section.title}</h3>
                  <p className="mt-1">{section.body}</p>
                </section>
              ))}
            </div>
          </div>

          <label className="mt-5 flex cursor-pointer items-start gap-3 text-[13px] leading-5 text-[#1f2937]">
            <input
              type="checkbox"
              className="mt-0.5 h-4 w-4 shrink-0 accent-[#1d335c]"
              checked={acknowledged}
              onChange={(event) => {
                setAcknowledged(event.currentTarget.checked)
              }}
            />
            <span>I have read and understand the terms of use and professional interpretation requirements for these medical records.</span>
          </label>

          <div className="mt-5 grid gap-2 sm:grid-cols-[1fr_120px]">
            <button
              type="button"
              className={cn(
                'inline-flex min-h-11 items-center justify-center gap-3 bg-[#1d335c] px-4 py-2 text-xs font-semibold uppercase text-white transition-colors hover:bg-[#12264b] focus:outline-none focus:ring-2 focus:ring-[#1d335c] focus:ring-offset-2',
                !acknowledged && 'cursor-not-allowed opacity-50 hover:bg-[#1d335c]',
              )}
              disabled={!acknowledged}
              onClick={onConfirm}
            >
              <span>Confirm and Continue to Viewer</span>
              <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
            </button>
            <button
              type="button"
              className="inline-flex min-h-11 items-center justify-center border border-[#c5ccd9] bg-white px-4 py-2 text-xs font-semibold uppercase text-[#111827] transition-colors hover:bg-[#f6f8fd] focus:outline-none focus:ring-2 focus:ring-[#1d335c] focus:ring-offset-2"
              onClick={onCancel}
            >
              Cancel
            </button>
          </div>

          <footer className="mt-auto flex items-center justify-between border-t border-[#e7ebf2] pt-5 text-xs text-[#536684]">
            <ShieldCheck className="h-4 w-4" aria-label="Privacy protected" />
            <span>Privacy Policy</span>
          </footer>
        </section>
      </div>
      <WindowControls />
    </dialog>
  )
}

function UsageGuide({ onClose }: { onClose: () => void }) {
  const dialog = useViewerDialog()
  return (
    <dialog
      ref={dialog}
      className="viewer-dialog grid grid-rows-[minmax(0,1fr)] place-items-center bg-black/45 px-4 py-6 text-[#111827]"
      onCancel={onClose}
      aria-labelledby="usage-guide-title"
    >
      <section className="flex max-h-full w-full max-w-4xl flex-col overflow-hidden rounded-lg border border-[#c5ccd9] bg-white shadow-[0_16px_40px_rgba(15,23,42,0.22)]">
        <header className="flex shrink-0 items-center gap-3 border-b border-[#e4e8f0] px-5 py-4">
          <CircleHelp className="h-5 w-5 shrink-0 text-[#1d335c]" aria-hidden="true" />
          <div className="min-w-0">
            <h2 id="usage-guide-title" className="text-sm font-bold">How to use WSI Hive</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">Select, then inspect your whole-slide images.</p>
          </div>
          <button
            type="button"
            className="ml-auto inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-border bg-card transition-colors hover:bg-background focus:outline-none focus:ring-2 focus:ring-[#1d335c] focus:ring-offset-2"
            aria-label="Close how to use guide"
            onClick={onClose}
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </header>

        <div className="min-h-0 overflow-y-auto p-5">
          <div className="grid gap-4 lg:grid-cols-2">
            <section className="rounded-lg border border-[#d9dde2] bg-[#f6f7f8] p-4">
              <div className="flex items-center gap-2 text-xs font-bold uppercase text-[#4f565d]">
                <PanelLeft className="h-4 w-4" aria-hidden="true" />
                Pick a Slide
              </div>
              <div className="mt-4 grid min-h-32 grid-cols-[72px_1fr] overflow-hidden rounded-md border border-[#dfe3e8] bg-white">
                <div className="space-y-2 border-r border-[#e4e7eb] p-2">
                  <div className="rounded border border-[#d0c5ad] bg-[#f2eee5] p-1">
                    <div className="h-8 rounded bg-[#dcdee0]" />
                    <div className="mt-1 h-1.5 rounded bg-[#5f6468]" />
                  </div>
                  <div className="rounded border border-[#dfe3e8] p-1">
                    <div className="h-8 rounded bg-[#e1e4df]" />
                  </div>
                </div>
                <div className="grid place-items-center bg-white">
                  <MousePointer2 className="h-10 w-10 text-[#5f6468]" aria-hidden="true" />
                </div>
              </div>
              <p className="mt-3 text-xs leading-5 text-[#4b5563]">Choose a slide thumbnail in the sidebar to open it in the viewer.</p>
            </section>

            <section className="rounded-lg border border-[#d9dde2] bg-[#f6f7f8] p-4">
              <div className="flex items-center gap-2 text-xs font-bold uppercase text-[#4f565d]">
                <ScanSearch className="h-4 w-4" aria-hidden="true" />
                Inspect
              </div>
              <div className="mt-4 rounded-md border border-[#dfe3e8] bg-white p-3">
                <div className="relative h-28 overflow-hidden rounded bg-[#f7f7f7]">
                  <div className="absolute left-5 top-4 h-16 w-28 rotate-[-8deg] rounded-full border-4 border-[#dcdee0] bg-[#f2eee5]" />
                  <div className="absolute bottom-4 right-5 h-12 w-20 rotate-[10deg] rounded-full border-4 border-[#e1e4df] bg-[#eadfd3]" />
                  <div className="absolute left-1/2 top-1/2 h-12 w-12 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[#5f6468] bg-white/70" />
                </div>
                <div className="mt-3 flex items-center justify-center gap-3 text-[#5f6468]">
                  <ZoomIn className="h-5 w-5" aria-label="Zoom" />
                  <Hand className="h-5 w-5" aria-label="Pan" />
                </div>
              </div>
              <p className="mt-3 text-xs leading-5 text-[#4b5563]">Scroll to zoom. Drag to pan across the tissue. Use full screen for more room.</p>
            </section>
          </div>
        </div>
      </section>
      <WindowControls />
    </dialog>
  )
}

export default function App({ electrobunSilentRecover = false }: AppProps) {
  const platform = window.wsiApi?.platform
  const [info, setInfo] = useState<SlidesInfo | null>(null)
  const [slides, setSlides] = useState<ScannedSlide[]>([])
  const [loading, setLoading] = useState(true)
  const [scanComplete, setScanComplete] = useState(false)
  const scanRequest = useRef(0)
  useEffect(() => {
    if (!scanComplete) return
    const timeout = window.setTimeout(() => setScanComplete(false), 1800)
    return () => window.clearTimeout(timeout)
  }, [scanComplete])
  const [sidebar, setSidebar] = useState<boolean>(() => readSidebar())
  const sidebarButton = useRef<HTMLButtonElement>(null)
  const previousSidebar = useRef(sidebar)
  useLayoutEffect(() => {
    if (previousSidebar.current !== sidebar) {
      sidebarButton.current?.focus({ preventScroll: true })
      previousSidebar.current = sidebar
    }
  }, [sidebar])
  const [showSlidesRoot, setShowSlidesRoot] = useState(false)
  const [active, setActive] = useState<ScannedSlide | null>(null)
  const [wsiUrl, setWsiUrl] = useState<string | null>(null)
  const [openingSlide, setOpeningSlide] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [thumbs, setThumbs] = useState<Record<string, string | null>>({})
  const barcodes = useSlideBarcodes(slides, thumbs)
  // Skip the legal notice if it was already accepted recently (e.g. after a
  // WebContent-process crash auto-reload). Avoids the user perceiving the
  // recovery as a full app restart.
  const [showLegalNotice, setShowLegalNotice] = useState<boolean>(() => !legalAcceptanceFresh())
  const [showUsageGuide, setShowUsageGuide] = useState(false)
  const [showChangeFolderUnlocked, setShowChangeFolderUnlocked] = useState(false)
  /** Covers header/sidebar/main so user never sees empty-state flash during Electrobun crash recovery. */
  const [recoveryVeil, setRecoveryVeil] = useState(() => electrobunSilentRecover)
  const embeddedThumbDone = useRef<Set<string>>(new Set())
  const openRequestId = useRef(0)
  const folderSecretTapCountRef = useRef(0)
  const folderSecretTapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const restoreAttemptedRef = useRef(false)

  useEffect(() => {
    return () => {
      if (folderSecretTapTimerRef.current) {
        clearTimeout(folderSecretTapTimerRef.current)
      }
    }
  }, [])

  const registerFolderSecretTap = useCallback(() => {
    if (folderSecretTapTimerRef.current) {
      clearTimeout(folderSecretTapTimerRef.current)
    }
    folderSecretTapCountRef.current += 1
    if (folderSecretTapCountRef.current >= 7) {
      folderSecretTapCountRef.current = 0
      setShowChangeFolderUnlocked(true)
    } else {
      folderSecretTapTimerRef.current = setTimeout(() => {
        folderSecretTapCountRef.current = 0
      }, 2000)
    }
  }, [])

  const endRecoveryVeil = useCallback(() => {
    setRecoveryVeil(false)
  }, [])

  /** Never leave user behind an infinite veil if OSD fails silently. */
  useEffect(() => {
    if (!recoveryVeil) return
    const id = window.setTimeout(() => {
      setRecoveryVeil(false)
    }, 90_000)
    return () => window.clearTimeout(id)
  }, [recoveryVeil])

  const rescan = useCallback(async (manual = false) => {
    if (!window.wsiApi) {
      return
    }
    const request = ++scanRequest.current
    setScanComplete(false)
    setLoading(true)
    setErr(null)
    try {
      const s = await window.wsiApi.rescan()
      if (request !== scanRequest.current) return
      // Paths can be reused for different slides. Never reuse a previous scan's barcode image.
      setThumbs({})
      setSlides(s)
      embeddedThumbDone.current = new Set()
      setScanComplete(manual)
    } catch (e) {
      if (request === scanRequest.current) setErr(String(e))
    } finally {
      if (request === scanRequest.current) setLoading(false)
    }
  }, [])

  const changeScannedFolderPath = useCallback(async () => {
    const api = window.wsiApi
    if (!api) {
      return
    }
    try {
      const r = await api.pickSlidesFolder()
      if (r.cancelled) {
        return
      }
      // A pending open from the previous folder may finish after the switch.
      openRequestId.current++
      setSlides([])
      setThumbs({})
      setInfo(r.info)
      setActive(null)
      setWsiUrl(null)
      setOpeningSlide(false)
      rememberActiveSlide(null)
      restoreAttemptedRef.current = true
      endRecoveryVeil()
      await rescan()
    } catch (e) {
      setErr(String(e))
    }
  }, [rescan, endRecoveryVeil])

  useEffect(() => {
    if (showLegalNotice) {
      return
    }
    if (!window.wsiApi) {
      setErr('wsiApi missing (not running in a desktop shell)')
      return
    }
    window.wsiApi
      .getInfo()
      .then(setInfo)
      .catch((e) => setErr(String(e)))
    rescan()
  }, [rescan, showLegalNotice])

  const openSlide = useCallback(async (sl: ScannedSlide) => {
    const requestId = openRequestId.current + 1
    openRequestId.current = requestId
    setErr(null)
    if (sl.unsupportedReason) {
      setActive(sl)
      setWsiUrl(null)
      setOpeningSlide(false)
      setErr(sl.unsupportedReason)
      rememberActiveSlide(null)
      endRecoveryVeil()
      return
    }
    setActive(sl)
    setWsiUrl(null)
    setOpeningSlide(true)
    rememberActiveSlide(sl.id)
    try {
      const u = await window.wsiApi.pathToWsiUrl(sl.absolutePath)
      if (openRequestId.current !== requestId) {
        return
      }
      setWsiUrl(u)
      setOpeningSlide(false)
    } catch (e) {
      if (openRequestId.current !== requestId) {
        return
      }
      setWsiUrl(null)
      setOpeningSlide(false)
      setErr(String(e))
      endRecoveryVeil()
    }
  }, [endRecoveryVeil])

  const handleViewerError = useCallback((e: string) => {
    setOpeningSlide(false)
    setErr(e)
    endRecoveryVeil()
  }, [endRecoveryVeil])

  /** Keep `thumbs` in sync with scan payload (Evidence / zip / embedded-at-scan). Preserves runtime embedded strings when a slide has no scan thumbnail. */
  useEffect(() => {
    setThumbs((prev) => {
      const next: Record<string, string | null> = {}
      for (const sl of slides) {
        const scan =
          typeof sl.thumbnailDataUrl === 'string' && sl.thumbnailDataUrl.length > 0
            ? sl.thumbnailDataUrl
            : null
        if (scan) {
          next[sl.id] = scan
        } else {
          const prior = prev[sl.id]
          next[sl.id] = typeof prior === 'string' && prior.length > 0 ? prior : null
        }
      }
      return capRuntimeThumbnailStrings(next, slides)
    })
  }, [slides])

  useEffect(() => {
    rememberSidebar(sidebar)
  }, [sidebar])

  /** After a crash auto-recovery, re-open the previously active slide so the
   *  user perceives a brief freeze rather than a full app reset. Runs once
   *  per mount, after the first scan completes. */
  useEffect(() => {
    if (restoreAttemptedRef.current) return
    if (loading) return
    if (active) return
    if (showLegalNotice) return
    const lastId = readActiveSlide()
    if (!lastId) {
      restoreAttemptedRef.current = true
      endRecoveryVeil()
      return
    }
    const match = slides.find((s) => s.id === lastId)
    restoreAttemptedRef.current = true
    if (match && !match.unsupportedReason) {
      void openSlide(match)
    } else {
      rememberActiveSlide(null)
      endRecoveryVeil()
    }
  }, [loading, slides, active, showLegalNotice, openSlide, endRecoveryVeil])

  useEffect(() => {
    if (!active || active.unsupportedReason || embeddedThumbDone.current.has(active.id)) {
      return
    }
    if (active.thumbnailDataUrl) {
      embeddedThumbDone.current.add(active.id)
      return
    }
    embeddedThumbDone.current.add(active.id)
    const scan = scanRequest.current
    void window.wsiApi
      .embeddedLabelThumbnail(active.absolutePath)
      .then((thumbnailDataUrl) => {
        if (scan !== scanRequest.current) return
        setThumbs((m) => {
          const next = { ...m }
          delete next[active.id]
          const scanUrl =
            typeof active.thumbnailDataUrl === 'string' && active.thumbnailDataUrl.length > 0
              ? active.thumbnailDataUrl
              : undefined
          next[active.id] = thumbnailDataUrl || m[active.id] || scanUrl || null
          return capRuntimeThumbnailStrings(next, slides)
        })
      })
      .catch(() => {
        if (scan !== scanRequest.current) return
        setThumbs((m) => ({
          ...m,
          [active.id]: m[active.id] || null,
        }))
      })
  }, [active, slides])

  return (
    <div className="flex h-screen w-screen min-h-0 flex-col overflow-hidden bg-background">
      <header
        className={cn(
          'flex h-12 shrink-0 items-center border-b border-border px-3',
          !showLegalNotice && !showUsageGuide && 'app-drag',
          platform === 'darwin' && 'pl-[120px]',
          platform === 'win32' && 'pr-[150px]',
        )}
      >
        <img
          src={uhnLabsLogoUrl}
          alt="UHN Laboratory Medicine"
          className="h-8 min-w-0 object-contain object-left"
          draggable={false}
        />
        <button
          type="button"
          className="app-no-drag titlebar-action ml-auto shrink-0"
          aria-label="Show how to use WSI Hive"
          aria-haspopup="dialog"
          onClick={() => setShowUsageGuide(true)}
        >
          <CircleHelp className="size-4" strokeWidth={1.75} aria-hidden="true" />
          How to use
        </button>
        {!showLegalNotice && !showUsageGuide && <WindowControls />}
      </header>
      <div className="flex min-h-0 min-w-0 flex-1">
        <aside
          className={cn(
            'flex shrink-0 flex-col border-r border-border bg-card transition-[width]',
            sidebar ? 'w-72' : 'invisible w-0 overflow-hidden',
          )}
        >
          <div className="flex h-9 shrink-0 items-center border-b border-border px-2">
            {info && (
              <button
                type="button"
                className="slide-header-action mr-1"
                title={showSlidesRoot ? 'Hide slides folder path' : info.slidesRoot}
                aria-label="Toggle slides folder path"
                aria-expanded={showSlidesRoot}
                onClick={() => {
                  registerFolderSecretTap()
                  setShowSlidesRoot((show) => !show)
                }}
              >
                <FolderOpen className="size-4" strokeWidth={1.75} aria-hidden="true" />
              </button>
            )}
            <button
              type="button"
              className="slides-rescan group -ml-1 inline-flex h-7 items-center gap-2 rounded-md px-1 text-xs font-medium"
              title="Rescan slides"
              aria-label="Slides — rescan"
              aria-busy={loading}
              aria-disabled={loading}
              onClick={() => { if (!loading) void rescan(true) }}
            >
              Slides
              {loading ? (
                <LoaderCircle className="size-3.5 text-[#536178] motion-safe:animate-spin" aria-hidden="true" />
              ) : scanComplete ? (
                <Check className="size-3.5 text-[#27634b]" aria-hidden="true" />
              ) : (
                <RefreshCw
                  className="size-3.5 text-[#536178] opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 motion-safe:transition-opacity"
                  aria-hidden="true"
                />
              )}
            </button>
            <span role="status" aria-atomic="true" className="ml-1 text-xs text-muted-foreground">
              {loading ? 'Scanning…' : scanComplete ? (
                <span className="text-[#27634b]">Scanned<span className="sr-only">. {slides.length} slides found.</span></span>
              ) : null}
            </span>
            <button
              ref={sidebar ? sidebarButton : null}
              type="button"
              className="ml-auto rounded p-1 hover:bg-background"
              onClick={() => {
                setSidebar((s) => !s)
              }}
              title="Toggle"
              aria-label="Hide slides"
              aria-expanded={sidebar}
            >
              {sidebar ? <ChevronLeft className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-2">
            {info && (showSlidesRoot || showChangeFolderUnlocked) && (
              <div className="mb-2">
                {showChangeFolderUnlocked && (
                  <button
                    type="button"
                    className="rounded border border-border/70 bg-background px-1 py-px text-[9px] leading-tight text-muted-foreground hover:bg-background/80"
                    title="Pick a different folder to scan for slides (this session only)"
                    onClick={() => {
                      void changeScannedFolderPath()
                    }}
                  >
                    change folder path
                  </button>
                )}
                {showSlidesRoot && (
                  <p className="mt-1 break-all text-[10px] text-muted-foreground" title={info.slidesRoot}>
                    {info.slidesRoot}
                  </p>
                )}
              </div>
            )}
            <ul className="flex flex-col gap-2">
              {slides.map((s) => {
                const rawThumb = thumbs[s.id]
                const scanThumb =
                  typeof s.thumbnailDataUrl === 'string' && s.thumbnailDataUrl.length > 0
                    ? s.thumbnailDataUrl
                    : undefined
                const thumb =
                  typeof rawThumb === 'string'
                    ? rawThumb
                    : rawThumb === null
                      ? null
                      : scanThumb
                const isNdpiEmbeddedThumb =
                  active?.id === s.id &&
                  typeof thumb === 'string' &&
                  s.ext.toLowerCase() === '.ndpi' &&
                  (!scanThumb || thumb !== scanThumb)
                const thumbClassName = isNdpiEmbeddedThumb
                  ? cn('h-full w-full object-cover object-left', 'rotate-90')
                  : 'h-full w-full object-contain'
                const labelLines = slideLabelLines(s, barcodes.get(s.id))
                const canOpen = !s.unsupportedReason
                return (
                  <li key={s.id}>
                    <button
                      type="button"
                      onClick={() => {
                        void openSlide(s)
                      }}
                      title={s.unsupportedReason || labelLines.join('\n')}
                      aria-current={active?.id === s.id ? 'true' : undefined}
                      className={cn(
                        'flex w-full flex-col overflow-hidden rounded-lg border p-2 text-left text-xs transition-colors',
                        active?.id === s.id
                          ? 'border-amber-500/80 bg-background'
                          : 'border-border hover:bg-background/80',
                        !canOpen && 'opacity-60',
                      )}
                    >
                      <div className="flex items-start gap-2">
                        <div aria-hidden="true" className="size-14 shrink-0 overflow-hidden rounded bg-background">
                          {typeof thumb === 'string' ? (
                            <img src={thumb} alt="" className={thumbClassName} />
                          ) : thumb === null ? (
                            <div className="grid h-full w-full place-items-center px-1 text-center text-[8px] font-medium leading-tight text-muted-foreground">
                              <span className="line-clamp-4 whitespace-pre-line break-all" title={labelLines.join('\n')}>{labelLines.join('\n')}</span>
                            </div>
                          ) : (
                            <div className="flex h-full w-full items-center justify-center text-[9px] text-muted-foreground">
                              …
                            </div>
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-medium" title={labelLines[0]}>{labelLines[0]}</div>
                          {labelLines[1] && <div className="mt-0.5 truncate text-[10px] text-muted-foreground">{labelLines[1]}</div>}
                        </div>
                      </div>
                    </button>
                  </li>
                )
              })}
            </ul>
            {!loading && slides.length === 0 && (
              <p className="text-xs text-muted-foreground">No WSI in Slides. Add files under the Slides folder and rescan.</p>
            )}
          </div>
        </aside>
        {!sidebar && (
          <button
            ref={sidebarButton}
            type="button"
            className="w-6 shrink-0 border-r border-border bg-card"
            onClick={() => {
              setSidebar(true)
            }}
            title="Show"
            aria-label="Show slides"
            aria-expanded={false}
          >
            <ChevronRight className="mx-auto h-4 w-4" />
          </button>
        )}
        <main className="relative min-h-0 min-w-0 flex-1 bg-white">
          {err && <div role="alert" className="absolute left-2 top-2 z-10 max-w-[90%] rounded bg-red-900/90 p-2 text-xs text-white">{err}</div>}
          {wsiUrl ? (
            <WsiOsdView
              wsiUrl={wsiUrl}
              className="h-full w-full"
              onError={handleViewerError}
              onViewportReady={endRecoveryVeil}
            />
          ) : openingSlide ? (
            <div className="flex h-full items-center justify-center px-8" role="status" aria-live="polite" aria-label="Loading slide">
              <div className="h-1 w-64 overflow-hidden rounded-full bg-[#dfe5ee]">
                <div className="h-full w-2/5 animate-pulse rounded-full bg-[#6b7890]" />
              </div>
            </div>
          ) : (
            <div className="flex h-full flex-col items-center justify-center gap-6 px-8 text-sm">
              <img
                src={uhnLabsLogoUrl}
                alt=""
                className="w-[min(560px,70vw)] max-w-full select-none opacity-[0.12] grayscale brightness-0"
                draggable={false}
                aria-hidden="true"
              />
              <div className="text-[#666]">Select a slide in the sidebar</div>
            </div>
          )}
        </main>
      </div>
      {showUsageGuide && (
        <UsageGuide
          onClose={() => {
            setShowUsageGuide(false)
          }}
        />
      )}
      {showLegalNotice && (
        <LegalClinicalNotice
          logoUrl={uhnLabsLogoUrl}
          onConfirm={() => {
            rememberLegalAcceptance()
            setShowLegalNotice(false)
          }}
          onCancel={() => {
            window.close()
          }}
        />
      )}
      {recoveryVeil && !showLegalNotice && (
        <div
          className="fixed inset-0 z-[45] flex flex-col items-center justify-center gap-3 bg-white"
          role="status"
          aria-live="polite"
          aria-label="Reconnecting"
        >
          <div className="h-1 w-64 overflow-hidden rounded-full bg-zinc-200">
            <div className="h-full w-2/5 animate-pulse rounded-full bg-zinc-400" />
          </div>
          <p className="text-xs text-slate-500">Reconnecting…</p>
        </div>
      )}
    </div>
  )
}
