import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../../db/db'
import { countLines } from '../../domain/calc/crossStitch'
import type { CrossStitchCalculation } from '../../domain/types'

/** The crosses that the chart of a saved calculation has now. Null if the chart was deleted, undefined while loading. */
export function useChartLines({ chartId, projectId }: CrossStitchCalculation) {
  return useLiveQuery(async () => {
    const chart = await db.charts.get(chartId)
    return chart?.projectId === projectId ? countLines(chart, await db.cells.get(chartId)) : null
  }, [chartId, projectId])
}
