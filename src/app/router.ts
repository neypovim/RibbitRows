import { useSyncExternalStore } from 'react'

/** Hash routes need no server rewrites, so they work on GitHub Pages and offline. */
export const paths = {
  home: '#/',
  project: (id: string) => `#/project/${id}`,
  newChart: (projectId: string) => `#/project/${projectId}/new-chart`,
  /** From a picture: a chart in a project, or a new project with a chart. */
  fromPicture: (projectId?: string) => (projectId ? `#/project/${projectId}/from-picture` : '#/from-picture'),
  chart: (id: string) => `#/chart/${id}`,
  cells: (chartId: string) => `#/chart/${chartId}/cells`,
  /** The thread for a chart in cross stitch. */
  thread: (chartId: string) => `#/chart/${chartId}/thread`,
  calculators: '#/calculators',
  yarnCalculator: '#/calculators/yarn',
  /** The yarn calculator, opened from a project. */
  projectYarn: (projectId: string) => `#/project/${projectId}/yarn`,
  /** A saved yarn calculation. */
  calculation: (id: string) => `#/calculation/${id}`,
  counter: (id: string) => `#/counter/${id}`,
  grid: (chartId: string) => `#/chart/${chartId}/grid`,
}

export function goTo(path: string): void {
  location.hash = path
}

function subscribe(onChange: () => void) {
  addEventListener('hashchange', onChange)
  return () => removeEventListener('hashchange', onChange)
}

export function useRoute(): string[] {
  return useSyncExternalStore(subscribe, () => location.hash).split('/').slice(1).filter(Boolean)
}
