import { Icon } from '../../components/icons'
import { PALETTES, contrast, isHex, themeStyle } from '../../lib/theme'

/** The gym's two colours: pick a ready-made pair or any two colours, and see the app in them straight away. */
export function ColourPicker({ primary, secondary, name, onChange }: { primary: string; secondary: string; name: string; onChange: (p: string, s: string) => void }) {
  const same = isHex(primary) && isHex(secondary) && contrast(primary, secondary) < 1.4
  return (
    <div className="flex flex-col gap-4">
      <div>
        <p className="text-sm font-semibold text-strong">Gym colours</p>
        <p className="text-xs">The whole app, receipts, the sign-in page and your join page use them.</p>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Colour pairs">
        {PALETTES.map((p) => {
          const on = p.primary.toLowerCase() === primary.toLowerCase() && p.secondary.toLowerCase() === secondary.toLowerCase()
          return (
            <button key={p.name} type="button" role="radio" aria-checked={on} onClick={() => onChange(p.primary, p.secondary)}
              className={`flex items-center gap-2 rounded-xl border-2 bg-white p-2 text-left text-xs font-semibold text-strong ${on ? 'border-strong' : 'border-[#DCE4EF]'}`}>
              <span className="flex shrink-0 overflow-hidden rounded-lg" aria-hidden="true">
                <span className="h-8 w-6" style={{ background: p.primary }} /><span className="h-8 w-4" style={{ background: p.secondary }} />
              </span>
              {p.name}
            </button>
          )
        })}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <label className="flex items-center gap-3 rounded-xl border border-[#DCE4EF] bg-white p-2 text-sm font-semibold text-strong">
          <input type="color" value={isHex(primary) ? primary : '#0B1A33'} onChange={(e) => onChange(e.target.value.toUpperCase(), secondary)} className="h-10 w-12 cursor-pointer rounded border-0 bg-transparent" />
          <span>Main colour<span className="block font-mono text-xs font-normal text-ink">{primary}</span></span>
        </label>
        <label className="flex items-center gap-3 rounded-xl border border-[#DCE4EF] bg-white p-2 text-sm font-semibold text-strong">
          <input type="color" value={isHex(secondary) ? secondary : '#FFB81C'} onChange={(e) => onChange(primary, e.target.value.toUpperCase())} className="h-10 w-12 cursor-pointer rounded border-0 bg-transparent" />
          <span>Second colour<span className="block font-mono text-xs font-normal text-ink">{secondary}</span></span>
        </label>
      </div>
      {same && <p className="rounded-xl bg-warn-bg p-2 text-xs font-medium text-warn">These two colours look almost the same. Pick a second colour that stands out from the main one.</p>}
      <Preview primary={primary} secondary={secondary} name={name} />
    </div>
  )
}

/** A small copy of the app's home screen, drawn in the chosen colours. */
export function Preview({ primary, secondary, name, className = '' }: { primary: string; secondary: string; name: string; className?: string }) {
  return (
    <div style={themeStyle(primary, secondary)} className={`overflow-hidden rounded-2xl border border-[#DCE4EF] bg-surface text-ink ${className}`} aria-label="Preview of the app in these colours">
      <div className="flex items-center justify-between border-b-[3px] border-pop bg-brand px-3 py-2.5 text-white">
        <span className="flex items-center gap-2 text-sm font-black tracking-[0.18em]">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-pop text-on-pop"><Icon name="dumbbell" className="h-4 w-4" /></span>
          {(name.trim() || 'Your gym').split(/\s+/)[0].toUpperCase().slice(0, 12)}
        </span>
        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-white text-xs font-bold text-brand">T</span>
      </div>
      <div className="p-3">
        <div className="relative overflow-hidden rounded-xl bg-brand p-3 text-white">
          <div className="absolute -right-6 -top-6 h-20 w-20 rounded-full border-[14px] border-pop/25" />
          <p className="text-[11px] text-brand-muted">Monday 14 June</p>
          <p className="text-base font-extrabold">Good morning, Tendai</p>
          <div className="absolute bottom-0 left-0 h-1 w-full bg-pop" />
        </div>
        <div className="mt-2 grid grid-cols-3 gap-2 text-center">
          {[['86', 'Paid up'], ['31', 'In today'], ['$240', 'Today']].map(([v, l]) => (
            <div key={l} className="rounded-lg bg-white py-2"><p className="text-sm font-extrabold text-strong">{v}</p><p className="text-[10px]">{l}</p></div>
          ))}
        </div>
        <div className="mt-2 flex gap-2">
          <span className="flex-1 rounded-lg bg-brand py-2 text-center text-xs font-bold text-white">Check in</span>
          <span className="rounded-lg bg-pop px-3 py-2 text-center text-xs font-bold text-on-pop">+ Member</span>
        </div>
        <p className="mt-2 rounded-lg bg-brand-soft p-2 text-[11px] font-semibold text-brand">5 memberships end this week</p>
      </div>
    </div>
  )
}
