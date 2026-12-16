import { useEffect, useState } from 'react'

/** Only Windows Electron opts in. Other shells keep their native buttons. */
export function WindowControls() {
  const controls = window.wsiApi?.windowControls
  const [maximized, setMaximized] = useState(false)
  useEffect(() => controls?.onMaximized(setMaximized), [controls])
  if (!controls) return null
  const toggleLabel = maximized ? 'Restore down' : 'Maximize'

  return (
    <div className="app-no-drag window-controls" role="group" aria-label="Window controls">
      <button type="button" aria-label="Minimize" title="Minimize" onClick={() => controls.minimize()}>
        <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M1 6.5h10" /></svg>
      </button>
      <button type="button" aria-label={toggleLabel} title={toggleLabel} onClick={() => controls.toggleMaximize()}>
        <svg viewBox="0 0 12 12" aria-hidden="true">
          {maximized ? <path d="M3.5 3.5v-2h7v7h-2 M1.5 3.5h7v7h-7z" /> : <rect x="1.5" y="1.5" width="9" height="9" rx="1" />}
        </svg>
      </button>
      <button type="button" className="window-close" aria-label="Close window" title="Close" onClick={() => controls.close()}>
        <svg viewBox="0 0 12 12" aria-hidden="true"><path d="m1 1 10 10M11 1 1 11" /></svg>
      </button>
    </div>
  )
}
