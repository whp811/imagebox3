// WKWebView can reload the renderer after a crash. Local storage survives the reload.

const STORAGE_PREFIX = 'wsi-hive:'
const HEARTBEAT_KEY = `${STORAGE_PREFIX}heartbeat`
const LEGAL_KEY = `${STORAGE_PREFIX}legal-accepted-at`
const ACTIVE_SLIDE_KEY = `${STORAGE_PREFIX}active-slide-id`
const SIDEBAR_KEY = `${STORAGE_PREFIX}sidebar-open`

const HEARTBEAT_INTERVAL_MS = 4_000
// Allow time for the WebView to restart on slow drives.
const RECOVERY_WINDOW_MS = 120_000
const LEGAL_ACK_TTL_MS = 24 * 60 * 60 * 1000

// Recovery is optional when storage is unavailable or full.
function safeGet(key: string): string | null {
  try {
    return window.localStorage.getItem(key)
  } catch {
    return null
  }
}

function safeSet(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value)
  } catch {}
}

function safeDel(key: string): void {
  try {
    window.localStorage.removeItem(key)
  } catch {}
}

export function startHeartbeat(): () => void {
  const tick = () => safeSet(HEARTBEAT_KEY, String(Date.now()))
  tick()
  const id = window.setInterval(tick, HEARTBEAT_INTERVAL_MS)
  // A crash skips these events, leaving the heartbeat and slide ID available for recovery.
  const onTeardown = () => {
    safeDel(HEARTBEAT_KEY)
    safeDel(ACTIVE_SLIDE_KEY)
  }
  window.addEventListener('pagehide', onTeardown)
  window.addEventListener('beforeunload', onTeardown)
  return () => {
    window.clearInterval(id)
    window.removeEventListener('pagehide', onTeardown)
    window.removeEventListener('beforeunload', onTeardown)
  }
}

export function detectCrashRecovery(): boolean {
  const raw = safeGet(HEARTBEAT_KEY)
  if (!raw) return false
  const last = Number.parseInt(raw, 10)
  if (!Number.isFinite(last)) return false
  return Date.now() - last <= RECOVERY_WINDOW_MS
}

export function rememberLegalAcceptance(): void {
  safeSet(LEGAL_KEY, String(Date.now()))
}

export function legalAcceptanceFresh(): boolean {
  const raw = safeGet(LEGAL_KEY)
  if (!raw) return false
  const at = Number.parseInt(raw, 10)
  if (!Number.isFinite(at)) return false
  return Date.now() - at <= LEGAL_ACK_TTL_MS
}

export function rememberActiveSlide(id: string | null): void {
  if (id) safeSet(ACTIVE_SLIDE_KEY, id)
  else safeDel(ACTIVE_SLIDE_KEY)
}

export function readActiveSlide(): string | null {
  return safeGet(ACTIVE_SLIDE_KEY)
}

export function rememberSidebar(open: boolean): void {
  safeSet(SIDEBAR_KEY, open ? '1' : '0')
}

export function readSidebar(): boolean {
  const raw = safeGet(SIDEBAR_KEY)
  if (raw == null) return true
  return raw !== '0'
}
