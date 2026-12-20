import type { ProjectBundle } from './format'

/** The same project under new ids, so it can live next to the original. */
export function copyBundle(bundle: ProjectBundle, name: string): ProjectBundle {
  const projectId = crypto.randomUUID()
  const ids = new Map([...bundle.charts, ...bundle.images, ...bundle.calculations, ...bundle.counters].map(({ id }) => [id, crypto.randomUUID() as string]))
  const newId = (id: string) => {
    const value = ids.get(id)
    if (!value) throw new Error(`Unknown id ${id}`)
    return value
  }
  return {
    project: { ...bundle.project, id: projectId, name },
    charts: bundle.charts.map((c) =>
      c.source === 'image' ? { ...c, id: newId(c.id), projectId, imageId: newId(c.imageId) } : { ...c, id: newId(c.id), projectId },
    ),
    images: bundle.images.map((i) => ({ ...i, id: newId(i.id), projectId })),
    progress: bundle.progress.map((p) => ({ ...p, chartId: newId(p.chartId) })),
    cells: bundle.cells.map((c) => ({ ...c, chartId: newId(c.chartId), projectId })),
    calculations: bundle.calculations.map((c) => ({
      ...c,
      id: newId(c.id),
      projectId,
      // The chart may have been deleted.
      ...(c.kind === 'cross-stitch' && { chartId: ids.get(c.chartId) ?? c.chartId }),
    })),
    counters: bundle.counters.map((c) => ({
      ...c,
      id: newId(c.id),
      projectId,
      ...(c.source && { source: { ...c.source, calculationId: newId(c.source.calculationId) } }),
    })),
  }
}
