import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState, type ReactNode } from 'react'
import { db } from '../../db/db'
import { ensureThumbnail, isCurrent, sourceKey } from '../../db/thumbnails'
import { rowToLine } from '../../domain/grid/layout'
import type { ChartState } from '../../domain/progress/summary'

interface Props extends ChartState {
  /** Dims the completed rows, as the tracker does. */
  dimmed: boolean
  /** Shown while there is no thumbnail. */
  fallback: ReactNode
}

/** The chart's thumbnail. */
export function ChartPicture({ chart, progress, dimmed, fallback }: Props) {
  const stored = useLiveQuery(async () => (await db.thumbnails.get(chart.id)) ?? null, [chart.id])
  const thumbnail = stored && isCurrent(stored, chart) ? stored : null
  const outdated = stored !== undefined && thumbnail === null
  const blob = thumbnail?.blob
  const [url, setUrl] = useState<string | null>(null)

  // Charts from before thumbnails existed get theirs the first time they are listed.
  useEffect(() => {
    if (outdated) void ensureThumbnail(chart.id)
  }, [outdated, chart.id, sourceKey(chart)])

  useEffect(() => {
    if (!blob) return
    const next = URL.createObjectURL(blob)
    setUrl(next)
    return () => {
      setUrl(null)
      URL.revokeObjectURL(next)
    }
  }, [blob])

  if (!thumbnail || !url) return fallback
  const { width, height } = thumbnail
  const rowHeight = height / chart.rows
  return (
    <>
      <img className="chart-picture" src={url} alt="" width={width} height={height} />
      {/* "slice" crops the same way as object-fit: cover. */}
      {dimmed && (
        <svg className="chart-done" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <path d={progress.completedRows.map((row) => `M0 ${rowToLine(chart, row) * rowHeight}h${width}v${rowHeight}h${-width}z`).join('')} />
        </svg>
      )}
    </>
  )
}
