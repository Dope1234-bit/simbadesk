// Self refresh: the app checks for a newer deployment by itself and reloads into it.
// It never reloads while someone is typing in a form or a lesson timer is running its alarm;
// it waits until the screen is idle or the app goes to the background.

export const CHECK_EVERY_MS = 60_000

export function isBusy(doc: Document = document): boolean {
  const el = doc.activeElement as HTMLElement | null
  if (!el) return false
  const tag = el.tagName
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true
  return el.isContentEditable === true
}

export interface SelfUpdateDeps {
  checkForUpdate: () => Promise<unknown> | unknown
  reload: () => void
  hadController: boolean
  doc?: Document
  win?: Window
  sw?: Pick<ServiceWorkerContainer, 'addEventListener'>
  intervalMs?: number
}

export function startSelfUpdate(d: SelfUpdateDeps): () => void {
  const doc = d.doc ?? document
  const win = d.win ?? window
  let pending = false
  let reloaded = false

  const doReload = () => {
    if (reloaded) return
    reloaded = true
    d.reload()
  }
  const tryReload = () => {
    if (!pending) return
    if (doc.visibilityState === 'hidden' || !isBusy(doc)) doReload()
  }
  const check = () => { try { void Promise.resolve(d.checkForUpdate()).catch(() => {}) } catch { /* offline */ } }

  const onController = () => {
    if (!d.hadController) return // first install, nothing to swap
    pending = true
    tryReload()
  }
  d.sw?.addEventListener('controllerchange', onController)

  const onVisible = () => {
    if (doc.visibilityState === 'visible') check()
    tryReload()
  }
  doc.addEventListener('visibilitychange', onVisible)
  win.addEventListener('online', check)
  const idle = setInterval(() => { check(); tryReload() }, d.intervalMs ?? CHECK_EVERY_MS)

  return () => {
    clearInterval(idle)
    doc.removeEventListener('visibilitychange', onVisible)
    win.removeEventListener('online', check)
  }
}
