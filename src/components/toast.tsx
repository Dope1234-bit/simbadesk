import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react'

type Tone = 'ok' | 'bad' | 'info'
interface Toast { id: number; tone: Tone; text: string }
interface Api { show: (text: string, tone?: Tone) => void; ok: (text: string) => void; fail: (text: string) => void }
const Ctx = createContext<Api>({ show: () => {}, ok: () => {}, fail: () => {} })
export const useToast = () => useContext(Ctx)

/** Short success / error messages at the bottom of the screen. Errors stay a little longer. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [list, setList] = useState<Toast[]>([])
  const next = useRef(1)
  const show = useCallback((text: string, tone: Tone = 'info') => {
    const id = next.current++
    setList((l) => [...l.slice(-3), { id, tone, text }])
    setTimeout(() => setList((l) => l.filter((t) => t.id !== id)), tone === 'bad' ? 6500 : 3500)
  }, [])
  const api = useMemo<Api>(() => ({ show, ok: (t) => show(t, 'ok'), fail: (t) => show(t, 'bad') }), [show])
  return (
    <Ctx.Provider value={api}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-20 z-[60] flex flex-col items-center gap-2 px-4 lg:bottom-6" aria-live="polite">
        {list.map((t) => (
          <div key={t.id} role={t.tone === 'bad' ? 'alert' : 'status'}
            className={`pointer-events-auto w-full max-w-md rounded-xl px-4 py-3 text-sm font-semibold shadow-lg ${t.tone === 'ok' ? 'bg-ok text-white' : t.tone === 'bad' ? 'bg-bad text-white' : 'bg-brand text-white'}`}>
            {t.text}
          </div>
        ))}
      </div>
    </Ctx.Provider>
  )
}
