import { PRODUCT, useGym } from '../lib/gym'
import { initials } from '../lib/format'

/** The gym's short name (or SimbaDesk before sign-in), spaced out. Each letter slides in, rests, slides out (see .wm-letter in index.css). */
export function Wordmark({ className = '', size = 'md' }: { className?: string; size?: 'sm' | 'md' | 'xl' }) {
  const gym = useGym()
  const word = shortWord(gym?.name ?? PRODUCT.name)
  const long = word.length > 8
  const sz = { sm: long ? 'text-sm tracking-[0.14em]' : 'text-base tracking-[0.28em]', md: long ? 'text-lg tracking-[0.16em]' : 'text-xl tracking-[0.32em]', xl: long ? 'text-4xl tracking-[0.18em] sm:text-5xl' : 'text-5xl tracking-[0.4em] sm:text-6xl' }[size]
  return (
    <span className={`inline-flex font-black ${sz} ${className}`} role="img" aria-label={word}>
      {word.split('').map((ch, i) => <span key={i} aria-hidden="true" className="wm-letter inline-block">{ch}</span>)}
    </span>
  )
}

/** "Iron Lion Gym & Fitness" -> "IRON"; "SimbaDesk" stays as it is. */
export const shortWord = (name: string) => {
  const w = name.replace(/\b(gym|fitness|club|health|centre|center|studio|the|and|of)\b|&/gi, ' ').trim().split(/\s+/)[0] || name
  return (w === PRODUCT.name ? w : w.toUpperCase()).slice(0, 14)
}

/** The SimbaDesk mark: a lion-gold dumbbell on the brand colour. */
export function LogoMark({ className = 'h-9 w-9', rounded = 'rounded-xl' }: { className?: string; rounded?: string }) {
  return (
    <span className={`flex shrink-0 items-center justify-center bg-brand text-pop ${rounded} ${className}`} aria-hidden="true">
      <svg viewBox="0 0 24 24" className="h-[58%] w-[58%]" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
        <path d="M6.5 6.5v11M17.5 6.5v11M3.5 9v6M20.5 9v6M6.5 12h11" />
      </svg>
    </span>
  )
}

/** A round badge with a member's initials, tinted by gender when known (no photos are stored). */
export function Avatar({ name, gender, className = 'h-11 w-11 text-sm' }: { name: string; gender?: 'male' | 'female' | null; className?: string }) {
  const tone = gender === 'female' ? 'bg-[#FDE3EF] text-[#9D174D]' : gender === 'male' ? 'bg-[#DCEBFD] text-[#1E3A8A]' : 'bg-brand-soft text-brand'
  return <span className={`flex shrink-0 items-center justify-center rounded-full font-extrabold ${tone} ${className}`} aria-hidden="true">{initials(name) || '?'}</span>
}
