import type { CSSProperties } from 'react'

interface Props {
  tone: 'lime' | 'cream'
  label: string
  value: number
  /** Left out if there is no end. */
  total?: string
  garment?: string | false
  /** Which way the row goes. Only in the small panel, which has no line for it. */
  arrow?: string
}

/** A large number, such as the current row. */
export function NumberBlock({ tone, label, value, total, garment, arrow }: Props) {
  return (
    // Screen readers get the full sentence in .status instead.
    <div className={`counter ${tone}`} aria-hidden="true">
      <span className="counter-label">{label}</span>
      {arrow && <span className="counter-arrow">{arrow}</span>}
      {/* Long numbers shrink to fit the block. */}
      <span className="counter-value" style={{ '--digits': String(value).length } as CSSProperties}><span>{value}</span></span>
      <span className="counter-total"><span>{total}</span>{garment && <span>{garment}</span>}</span>
    </div>
  )
}
