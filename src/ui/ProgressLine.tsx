import type { CSSProperties } from 'react'
import { Frog } from './Frog'

/** A dashed line with a solid completed part. The frog sits at the current position until the end. */
export function ProgressLine({ fraction, label }: { fraction: number; label: string }) {
  const finished = fraction >= 1
  return (
    <div
      className={finished ? 'progress-line finished' : 'progress-line'}
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.floor(fraction * 100)}
      style={{ '--fraction': fraction } as CSSProperties}
    >
      {!finished && <span className="progress-frog"><Frog size={28} /></span>}
    </div>
  )
}
