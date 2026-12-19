import { Icon } from '../../components/icons'
import { ACCENT_COLOURS, MAIN_COLOURS, PALETTE_GROUPS, PALETTES, contrast, isHex, themeStyle } from '../../lib/theme'

/** The gym's two colours: pick a ready-made pair or any two colours, and see the app in them straight away. */
export function ColourPicker({ primary, secondary, name, onChange }: { primary: string; secondary: string; name: string; onChange: (p: string, s: string) => void }) {
  const same = isHex(primary) && isHex(secondary) && contrast(primary, secondary) < 1.4
  return (
    <div className="flex flex-col gap-4">
      <div>
        <p className="text-sm font-semibold text-strong">Gym colours</p>
        <p className="text-xs">The whole app, receipts, the sign-in page and your join page use them.</p>
      </div>
      <PaletteGrid primary={primary} secondary={secondary} onChange={onChange} />
      <div className="flex flex-col gap-3 rounded-2xl bg-surface p-3">
        <p className="text-sm font-semibold text-strong">Or mix your own</p>
        <SwatchRow label="Main colour" colours={MAIN_COLOURS} value={primary} onPick={(c) => onChange(c, secondary)} />
        <SwatchRow label="Second colour" colours={ACCENT_COLOURS} value={secondary} onPick={(c) => onChange(primary, c)} />
        <p className="text-xs">Need your exact logo colours? Use the colour boxes below.</p>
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

/** Ready-made pairs in groups, each tile drawn like a little app screen. */
export function PaletteGrid({ primary, secondary, onChange, compact = false }: { primary: string; secondary: string; onChange: (p: string, s: string) => void; compact?: boolean }) {
  return (
    <div className="flex flex-col gap-4" role="radiogroup" aria-label="Colour pairs">
      {PALETTE_GROUPS.map((g) => (
        <div key={g}>
          <p className="mb-2 text-xs font-bold uppercase tracking-[0.1em] text-[#6B7A90]">{g}</p>
          <div className={`grid gap-2 ${compact ? 'grid-cols-3' : 'grid-cols-2 sm:grid-cols-3'}`}>
            {PALETTES.filter((p) => p.group === g).map((p) => {
              const on = p.primary.toLowerCase() === primary.toLowerCase() && p.secondary.toLowerCase() === secondary.toLowerCase()
              return (
                <button key={p.name} type="button" role="radio" aria-checked={on} aria-label={p.name} onClick={() => onChange(p.primary, p.secondary)}
                  className={`relative overflow-hidden rounded-xl bg-white text-left transition-transform active:scale-95 ${on ? 'ring-[3px] ring-strong ring-offset-2' : 'ring-1 ring-[#E3E9F2]'}`}>
                  <span className="block h-14 p-2" style={{ background: p.primary }} aria-hidden="true">
                    <span className="block h-2 w-10 rounded-full bg-white/80" />
                    <span className="mt-2 inline-block rounded-md px-2 py-1 text-[10px] font-extrabold" style={{ background: p.secondary, color: contrast('#111827', p.secondary) >= contrast('#FFFFFF', p.secondary) ? '#111827' : '#FFFFFF' }}>GO</span>
                  </span>
                  <span className="block h-1.5" style={{ background: p.secondary }} aria-hidden="true" />
                  <span className="block px-2 py-1.5 text-[11px] font-semibold leading-tight text-strong">{p.name}</span>
                  {on && <span className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-white text-strong"><Icon name="check" className="h-3.5 w-3.5" /></span>}
                </button>
              )
            })}
          </div>
        </div>
      ))}
    </div>
  )
}

function SwatchRow({ label, colours, value, onPick }: { label: string; colours: string[]; value: string; onPick: (c: string) => void }) {
  return (
    <div>
      <p className="mb-1.5 text-xs font-semibold text-strong">{label}</p>
      <div className="flex flex-wrap gap-2">
        {colours.map((c) => (
          <button key={c} type="button" aria-label={`${label} ${c}`} aria-pressed={c.toLowerCase() === value.toLowerCase()} onClick={() => onPick(c)}
            className={`h-9 w-9 rounded-full border border-black/10 transition-transform active:scale-90 ${c.toLowerCase() === value.toLowerCase() ? 'ring-[3px] ring-strong ring-offset-2' : ''}`} style={{ background: c }} />
        ))}
      </div>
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
