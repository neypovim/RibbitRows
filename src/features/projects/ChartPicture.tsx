import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState, type ReactNode } from 'react'
import { db } from '../../db/db'
import { ensureThumbnail, isCurrent } from '../../db/thumbnails'
import { rowToLine } from '../../domain/grid/layout'
import type { ChartState } from '../../domain/progress/summary'

/** The chart's thumbnail with the completed rows dimmed, or `fallback` while there is none. */
export function ChartPicture({ chart, progress, fallback }: ChartState & { fallback: ReactNode }) {
  const stored = useLiveQuery(async () => (await db.thumbnails.get(chart.id)) ?? null, [chart.id])
  const thumbnail = stored && isCurrent(stored, chart) ? stored : null
  const outdated = stored !== undefined && thumbnail === null
  const blob = thumbnail?.blob
  const [url, setUrl] = useState<string | null>(null)

  // Charts from before thumbnails existed get theirs the first time they are listed.
  useEffect(() => {
    if (outdated) void ensureThumbnail(chart.id)
  }, [outdated, chart.id, chart.imageId, chart.crop])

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
      <svg className="chart-done" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <path d={progress.completedRows.map((row) => `M0 ${rowToLine(chart, row) * rowHeight}h${width}v${rowHeight}h${-width}z`).join('')} />
      </svg>
    </>
  )
}
