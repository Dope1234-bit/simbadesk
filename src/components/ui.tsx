import { useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type Ref, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react'
import { cacheGet, cacheKey, cacheSet, isNetError } from '../lib/offline'
import { describeError } from '../lib/errors'

export function Button({ variant = 'primary', className = '', loading, children, disabled, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'danger' | 'ghost'; loading?: boolean }) {
  const styles = {
    primary: 'bg-brand text-white shadow-[0_6px_16px_rgba(15,23,42,0.22)] hover:bg-brand-dark active:scale-[0.98] disabled:bg-[#9DB3CC] disabled:shadow-none',
    secondary: 'bg-white text-brand border-[1.5px] border-[#DCE4EF] hover:bg-surface hover:border-[#C3D2E6] active:scale-[0.98] disabled:text-[#9DB3CC]',
    danger: 'bg-bad text-white hover:bg-[#931515] active:scale-[0.98] disabled:bg-[#d49a9a]',
    ghost: 'text-brand-2 hover:bg-surface disabled:text-[#9DB3CC]',
  }[variant]
  return (
    <button {...rest} disabled={disabled || loading}
      className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-[14px] px-4 text-sm font-bold transition-all disabled:cursor-not-allowed ${styles} ${className}`}>
      {loading && <Spinner small />}
      {children}
    </button>
  )
}

export function Spinner({ small }: { small?: boolean }) {
  return <span role="status" aria-label="Loading" className={`inline-block animate-spin rounded-full border-2 border-current border-t-transparent ${small ? 'h-4 w-4' : 'h-8 w-8 text-brand'}`} />
}

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-[18px] border border-[#EAF0F7] bg-white p-4 shadow-[0_1px_2px_rgba(14,27,46,0.04),0_8px_24px_rgba(15,23,42,0.06)] ${className}`}>{children}</div>
}

export function PageTitle({ title, subtitle, action }: { title: string; subtitle?: string; action?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 className="text-[22px] font-extrabold tracking-tight text-strong sm:text-2xl">{title}</h1>
        {subtitle && <p className="mt-1 text-sm">{subtitle}</p>}
      </div>
      {action}
    </div>
  )
}

export function Field({ label, hint, error, children }: { label: string; hint?: string; error?: string; children: (id: string) => ReactNode }) {
  const id = useId()
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-[13px] font-semibold text-[#34445C]">{label}</label>
      {children(id)}
      {hint && !error && <p className="text-xs">{hint}</p>}
      {error && <p role="alert" className="text-xs font-medium text-bad">{error}</p>}
    </div>
  )
}
const inputCls = 'min-h-12 w-full rounded-xl border-[1.5px] border-[#DCE4EF] bg-[#F8FAFD] px-3.5 text-base text-strong placeholder:text-[#8A97AB] focus:border-brand-2 focus:bg-white focus:shadow-[0_0_0_4px_rgba(15,23,42,0.08)] focus:outline-none sm:text-sm'
export const Input = (p: InputHTMLAttributes<HTMLInputElement> & { ref?: Ref<HTMLInputElement> }) => <input {...p} className={`${inputCls} ${p.className ?? ''}`} />
export const Select = (p: SelectHTMLAttributes<HTMLSelectElement>) => <select {...p} className={`${inputCls} ${p.className ?? ''}`} />
export const Textarea = (p: TextareaHTMLAttributes<HTMLTextAreaElement>) => <textarea {...p} className={`${inputCls} min-h-24 py-2 ${p.className ?? ''}`} />

export function ErrorBox({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-bad/30 bg-bad-bg p-3 text-sm text-bad">
      <span>{describeError(error)}</span>
      {onRetry && <Button variant="secondary" onClick={onRetry}>Try again</Button>}
    </div>
  )
}
export const Notice = ({ tone = 'info', children }: { tone?: 'info' | 'warn' | 'ok'; children: ReactNode }) => {
  const c = { info: 'bg-brand-soft text-brand', warn: 'bg-warn-bg text-warn', ok: 'bg-ok-bg text-ok' }[tone]
  return <div role="status" className={`rounded-xl p-3 text-sm ${c}`}>{children}</div>
}
export const Loading = () => <div className="flex justify-center p-10"><Spinner /></div>
export function Empty({ title, hint }: { title: string; hint?: string }) {
  return <div className="rounded-xl border border-dashed border-[#cfcfcf] p-8 text-center"><p className="font-semibold text-strong">{title}</p>{hint && <p className="mt-1 text-sm">{hint}</p>}</div>
}

export function Badge({ tone, children }: { tone: 'ok' | 'bad' | 'warn' | 'neutral' | 'info'; children: ReactNode }) {
  const c = { ok: 'bg-ok-bg text-ok', bad: 'bg-bad-bg text-bad', warn: 'bg-warn-bg text-warn', neutral: 'bg-surface text-ink', info: 'bg-brand-soft text-brand' }[tone]
  return <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${c}`}>{children}</span>
}

export function Pagination({ page, total, size, onPage }: { page: number; total: number; size: number; onPage: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / size))
  if (total <= size) return <p className="mt-3 text-xs">{total} {total === 1 ? 'record' : 'records'}</p>
  return (
    <div className="mt-3 flex items-center justify-between gap-2 text-sm">
      <Button variant="secondary" disabled={page === 0} onClick={() => onPage(page - 1)}>Previous</Button>
      <span>Page {page + 1} of {pages} · {total} records</span>
      <Button variant="secondary" disabled={page + 1 >= pages} onClick={() => onPage(page + 1)}>Next</Button>
    </div>
  )
}

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  // Keep the latest onClose in a ref. Parents (like the lesson timer) re-render every second and pass a new function each time;
  // depending on it would re-run this effect and steal focus from whatever the user is typing in.
  const closeRef = useRef(onClose)
  closeRef.current = onClose
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null
    ref.current?.focus()
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') closeRef.current() }
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('keydown', onKey); prev?.focus() }
  }, [])
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center" onMouseDown={(e) => { if (e.target === e.currentTarget) closeRef.current() }}>
      <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title}
        className="max-h-[90vh] w-full overflow-y-auto rounded-t-[24px] bg-white p-5 shadow-[0_-8px_40px_rgba(15,23,42,0.18)] sm:max-w-lg sm:rounded-[24px]">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-bold text-strong">{title}</h2>
          <button aria-label="Close" onClick={onClose} className="min-h-11 min-w-11 rounded-lg text-xl hover:bg-surface">×</button>
        </div>
        {children}
      </div>
    </div>
  )
}

/** Asks for a reason before a sensitive action (void, archive, correct). */
export function ReasonDialog({ title, label, confirmLabel, minLength = 5, danger, onConfirm, onClose }: {
  title: string; label: string; confirmLabel: string; minLength?: number; danger?: boolean
  onConfirm: (reason: string) => Promise<void>; onClose: () => void
}) {
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<unknown>(null)
  const ok = reason.trim().length >= minLength
  return (
    <Modal title={title} onClose={onClose}>
      <form className="flex flex-col gap-3" onSubmit={async (e) => {
        e.preventDefault(); if (!ok) return
        setBusy(true); setErr(null)
        try { await onConfirm(reason.trim()); onClose() } catch (x) { setErr(x) } finally { setBusy(false) }
      }}>
        <Field label={label} hint={`At least ${minLength} characters. This is saved in the audit history.`}>
          {(id) => <Textarea id={id} value={reason} onChange={(e) => setReason(e.target.value)} />}
        </Field>
        {err !== null && <ErrorBox error={err} />}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" variant={danger ? 'danger' : 'primary'} disabled={!ok} loading={busy}>{confirmLabel}</Button>
        </div>
      </form>
    </Modal>
  )
}

/**
 * Loads data for a page. Every answer is also kept on this phone; with no network the last saved copy is shown
 * instead of an error (`savedAt` tells the page how old it is).
 */
export function useAsync<T>(fn: () => Promise<T>, deps: unknown[]) {
  const [state, setState] = useState<{ data: T | null; error: unknown; loading: boolean; savedAt: number | null }>({ data: null, error: null, loading: true, savedAt: null })
  const [tick, setTick] = useState(0)
  useEffect(() => {
    let alive = true
    const key = cacheKey(fn.toString(), deps)
    setState((s) => ({ ...s, loading: true, error: null }))
    fn().then((data) => { cacheSet(key, data); if (alive) setState({ data, error: null, loading: false, savedAt: null }) })
      .catch((error) => {
        if (!alive) return
        const saved = isNetError(error) ? cacheGet<T>(key) : null
        setState(saved ? { data: saved.v, error: null, loading: false, savedAt: saved.at } : { data: null, error, loading: false, savedAt: null })
      })
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick])
  return { ...state, reload: () => setTick((t) => t + 1) }
}

export function useOnline() {
  const [online, setOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine)
  useEffect(() => {
    const on = () => setOnline(true), off = () => setOnline(false)
    window.addEventListener('online', on); window.addEventListener('offline', off)
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off) }
  }, [])
  return online
}

export function useDebounced<T>(value: T, ms = 300) {
  const [v, setV] = useState(value)
  useEffect(() => { const t = setTimeout(() => setV(value), ms); return () => clearTimeout(t) }, [value, ms])
  return v
}
