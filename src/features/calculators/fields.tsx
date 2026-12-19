import { isWrong } from '../../domain/calc/form'

interface DecimalProps {
  label: string
  value: string
  wrong?: boolean
  onChange: (value: string) => void
}

export function DecimalField({ label, value, wrong = isWrong(value), onChange }: DecimalProps) {
  return (
    <label className="field">
      {label}
      <input inputMode="decimal" autoComplete="off" maxLength={8} value={value} aria-invalid={wrong} onChange={(e) => onChange(e.target.value)} />
    </label>
  )
}

interface SelectProps<T extends string> {
  label: string
  value: T
  options: readonly { value: T; label: string }[]
  onChange: (value: T) => void
}

export function SelectField<T extends string>({ label, value, options, onChange }: SelectProps<T>) {
  return (
    <label className="field">
      {label}
      <select value={value} onChange={(e) => onChange(e.target.value as T)}>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </label>
  )
}
