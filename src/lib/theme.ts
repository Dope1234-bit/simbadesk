import type { CSSProperties } from 'react'

/** Gym colours: every gym picks a main colour and a second colour, and the whole app is drawn in them.
 *  The shades are worked out here so text always stays readable, whatever two colours the gym picks. */

export type PaletteGroup = 'Bold and dark' | 'Strong colour' | 'Soft and wellness' | 'Classic'
export interface Palette { name: string; primary: string; secondary: string; group: PaletteGroup }

/** Ready-made pairs, picked to look good on a gym sign, a T-shirt and a phone screen. A gym can also mix any two colours. */
export const PALETTES: Palette[] = [
  { group: 'Bold and dark', name: 'Midnight and lion gold', primary: '#0B1A33', secondary: '#FFB81C' },
  { group: 'Bold and dark', name: 'Black and blaze', primary: '#0A0A0A', secondary: '#FF6B00' },
  { group: 'Bold and dark', name: 'Black and volt', primary: '#0B0B0F', secondary: '#D4FF00' },
  { group: 'Bold and dark', name: 'Charcoal and red', primary: '#18181B', secondary: '#EF2B2D' },
  { group: 'Bold and dark', name: 'Graphite and ice', primary: '#1E2229', secondary: '#00D1FF' },
  { group: 'Bold and dark', name: 'Gunmetal and lime', primary: '#1F2A30', secondary: '#9BE15D' },
  { group: 'Strong colour', name: 'Royal blue and gold', primary: '#1338BE', secondary: '#FFC727' },
  { group: 'Strong colour', name: 'Crimson and black', primary: '#B3121D', secondary: '#111111' },
  { group: 'Strong colour', name: 'Zim green and gold', primary: '#0B6B3A', secondary: '#FFD100' },
  { group: 'Strong colour', name: 'Purple and lime', primary: '#4C1D95', secondary: '#B9F227' },
  { group: 'Strong colour', name: 'Teal and coral', primary: '#0E5E6F', secondary: '#FF7A59' },
  { group: 'Strong colour', name: 'Navy and coral', primary: '#1B2A4A', secondary: '#FF6F61' },
  { group: 'Soft and wellness', name: 'Plum and blush', primary: '#4A1942', secondary: '#F7A1C4' },
  { group: 'Soft and wellness', name: 'Mauve and peach', primary: '#5B3A55', secondary: '#FFB38A' },
  { group: 'Soft and wellness', name: 'Ocean and mint', primary: '#0B4F6C', secondary: '#7BE0AD' },
  { group: 'Soft and wellness', name: 'Sage and sand', primary: '#2F4A3A', secondary: '#E9C46A' },
  { group: 'Soft and wellness', name: 'Berry and rose', primary: '#7A1F4B', secondary: '#FFC2D4' },
  { group: 'Soft and wellness', name: 'Lavender night', primary: '#2E2A5A', secondary: '#C3B5FF' },
  { group: 'Classic', name: 'Maroon and gold', primary: '#6B0F1A', secondary: '#F2C14E' },
  { group: 'Classic', name: 'Forest and cream', primary: '#1B4332', secondary: '#F1E3B5' },
  { group: 'Classic', name: 'Coffee and copper', primary: '#3E2723', secondary: '#E08E45' },
  { group: 'Classic', name: 'Slate and sky', primary: '#263445', secondary: '#5EC8F2' },
  { group: 'Classic', name: 'Black and white', primary: '#111111', secondary: '#F5F5F5' },
  { group: 'Classic', name: 'Navy and red', primary: '#14213D', secondary: '#E63946' },
]
export const PALETTE_GROUPS: PaletteGroup[] = ['Bold and dark', 'Strong colour', 'Soft and wellness', 'Classic']
/** Single colours for mixing your own pair. */
export const MAIN_COLOURS = ['#0B1A33', '#0A0A0A', '#1E2229', '#1338BE', '#0E5E6F', '#0B6B3A', '#4C1D95', '#4A1942', '#B3121D', '#6B0F1A', '#3E2723', '#263445']
export const ACCENT_COLOURS = ['#FFB81C', '#FF6B00', '#D4FF00', '#EF2B2D', '#00D1FF', '#9BE15D', '#FFD100', '#FF7A59', '#F7A1C4', '#7BE0AD', '#C3B5FF', '#F5F5F5']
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
