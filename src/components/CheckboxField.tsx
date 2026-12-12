import type { ReactNode } from 'react'

interface CheckboxFieldProps {
  id: string
  checked: boolean
  onChange: (checked: boolean) => void
  label: ReactNode
  error?: string
  disabled?: boolean
}

export function CheckboxField({
  id,
  checked,
  onChange,
  label,
  error,
  disabled,
}: CheckboxFieldProps) {
  return (
    <div className="space-y-1">
      <label
        htmlFor={id}
        className={`flex cursor-pointer items-start gap-2.5 text-sm text-slate-600 select-none dark:text-slate-300 ${
          disabled ? 'cursor-not-allowed opacity-60' : ''
        }`}
      >
        <input
          id={id}
          type="checkbox"
          checked={checked}
          disabled={disabled}
          onChange={(e) => onChange(e.target.checked)}
          className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer rounded border-slate-300 bg-white text-violet-600 accent-violet-600 focus:ring-2 focus:ring-violet-500/30 dark:border-slate-600 dark:bg-slate-950 dark:text-violet-500 dark:accent-violet-500 dark:focus:ring-violet-500/40"
        />
        <span className="leading-snug">{label}</span>
      </label>
      {error && <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>}
    </div>
  )
}
