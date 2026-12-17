import type { InputHTMLAttributes, Ref } from 'react'

/** A big, single input with its label. */
export const Big = ({ ref, label, className = '', ...rest }: InputHTMLAttributes<HTMLInputElement> & { ref?: Ref<HTMLInputElement>; label: string }) => {
  const id = `su-${label.replace(/\W+/g, '-').toLowerCase()}`
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-xs font-bold uppercase tracking-[0.1em] text-[#8A97AA]">{label}</label>
      <input ref={ref} id={id} {...rest}
        className={`h-16 w-full rounded-2xl border-2 border-[#E3E9F2] bg-surface px-4 text-lg font-semibold text-strong outline-none transition-colors placeholder:font-normal placeholder:text-[#A3AFBF] focus:border-brand focus:bg-white focus-visible:outline-none ${className}`} />
    </div>
  )
}
