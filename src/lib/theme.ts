import type { CSSProperties } from 'react'

/** Gym colours: every gym picks a main colour and a second colour, and the whole app is drawn in them.
 *  The shades are worked out here so text always stays readable, whatever two colours the gym picks. */

export interface Palette { name: string; primary: string; secondary: string }

/** Ready-made pairs. A gym can also pick any two colours of its own. */
export const PALETTES: Palette[] = [
  { name: 'Midnight and lion gold', primary: '#0B1A33', secondary: '#FFB81C' },
  { name: 'Black and orange', primary: '#111827', secondary: '#F97316' },
  { name: 'Charcoal and lime', primary: '#1F2937', secondary: '#A3E635' },
  { name: 'Navy and gold', primary: '#0B3D91', secondary: '#F5B700' },
  { name: 'Green and yellow', primary: '#14532D', secondary: '#FACC15' },
  { name: 'Red and black', primary: '#B91C1C', secondary: '#111827' },
  { name: 'Graphite and cyan', primary: '#27272A', secondary: '#22D3EE' },
  { name: 'Slate and mint', primary: '#334155', secondary: '#6EE7B7' },
  { name: 'Charcoal and yellow', primary: '#262626', secondary: '#FDE047' },
  { name: 'Charcoal and coral', primary: '#292524', secondary: '#FB7185' },
  { name: 'Navy and lime', primary: '#172554', secondary: '#A3E635' },
  { name: 'Forest and lime', primary: '#064E3B', secondary: '#BEF264' },
  { name: 'Midnight and teal', primary: '#0F172A', secondary: '#2DD4BF' },
  { name: 'Purple and gold', primary: '#5B21B6', secondary: '#FBBF24' },
  { name: 'Plum and lime', primary: '#4A044E', secondary: '#A3E635' },
  { name: 'Teal and coral', primary: '#0F766E', secondary: '#FB7185' },
  { name: 'Maroon and cream', primary: '#7F1D1D', secondary: '#FDE68A' },
  { name: 'Royal blue and red', primary: '#1D4ED8', secondary: '#DC2626' },
  { name: 'Brown and sand', primary: '#78350F', secondary: '#FCD34D' },
  { name: 'Pink and navy', primary: '#BE185D', secondary: '#1E3A8A' },
  { name: 'Sky and white', primary: '#0369A1', secondary: '#E0F2FE' },
]
export const DEFAULT_PRIMARY = '#0B1A33'
export const DEFAULT_SECONDARY = '#FFB81C'

const HEX = /^#[0-9a-f]{6}$/i
export const isHex = (s: unknown): s is string => typeof s === 'string' && HEX.test(s)

type RGB = [number, number, number]
const toRgb = (h: string): RGB => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as RGB
const toHex = (c: RGB) => '#' + c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('').toUpperCase()
/** t = 0 gives a, t = 1 gives b */
export const mix = (a: string, b: string, t: number) => { const x = toRgb(a), y = toRgb(b); return toHex([0, 1, 2].map((i) => x[i] + (y[i] - x[i]) * t) as RGB) }
const lum = (h: string) => { const [r, g, b] = toRgb(h).map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4 }); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
export const contrast = (a: string, b: string) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05) }
/** darken (towards black) or lighten (towards white) in small steps until the colour reads on `bg` */
function readable(c: string, bg: string, min: number, towards: '#000000' | '#FFFFFF'): string {
  let out = c
  for (let i = 0; i < 60 && contrast(out, bg) < min; i++) out = mix(out, towards, 0.08)
  return contrast(out, bg) >= min ? out : towards
}

/** Every colour the app uses, worked out from the gym's two colours. */
export function themeVars(primary: string, secondary: string): Record<string, string> {
  const p0 = isHex(primary) ? primary.toUpperCase() : DEFAULT_PRIMARY
  const s = isHex(secondary) ? secondary.toUpperCase() : DEFAULT_SECONDARY
  const brand = readable(p0, '#FFFFFF', 5, '#000000')            // white text sits on it
  const brand2 = readable(mix(brand, '#FFFFFF', 0.16), '#FFFFFF', 4.5, '#000000')
  const dark = mix(brand, '#000000', 0.38)
  let soft = mix(brand, '#FFFFFF', 0.9)
  for (let i = 0; i < 10 && contrast(brand, soft) < 4.6; i++) soft = mix(soft, '#FFFFFF', 0.35)
  const muted = readable(mix(brand, '#FFFFFF', 0.7), brand, 4.5, '#FFFFFF') // light text on the main colour
  const onPop = contrast('#111827', s) >= contrast('#FFFFFF', s) ? '#111827' : '#FFFFFF'
  const popInk = readable(s, '#FFFFFF', 4.5, '#000000')             // the second colour as text on white
  return {
    '--color-brand': brand, '--color-brand-2': brand2, '--color-brand-dark': dark, '--color-brand-soft': soft, '--color-brand-muted': muted,
    '--color-pop': s, '--color-on-pop': onPop, '--color-pop-ink': popInk, '--color-pop-soft': mix(s, '#FFFFFF', 0.82),
    '--color-accent': brand2, '--color-accent-bg': soft, '--color-accent-ink': brand,
  }
}

/** Paint the page in these colours (or put back the SimbaDesk colours when both are missing). */
export function applyTheme(primary?: string | null, secondary?: string | null, el?: HTMLElement) {
  if (typeof document === 'undefined') return
  const root = el ?? document.documentElement
  const vars = themeVars(primary ?? DEFAULT_PRIMARY, secondary ?? DEFAULT_SECONDARY)
  for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v)
  if (!el) document.querySelector('meta[name="theme-color"]')?.setAttribute('content', vars['--color-brand'])
}
export const themeStyle = (primary: string, secondary: string) => themeVars(primary, secondary) as CSSProperties
