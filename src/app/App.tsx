import { useSyncExternalStore } from 'react'
import { isOutdated, onOutdated } from '../db/db'
import { CalculatorsPage } from '../features/calculators/CalculatorsPage'
import { CrossStitchPage } from '../features/calculators/CrossStitchPage'
import { SavedCalculationPage } from '../features/calculators/SavedCalculationPage'
import { YarnCalculatorPage } from '../features/calculators/YarnCalculatorPage'
import { CellEditorPage } from '../features/cell-editor/CellEditorPage'
import { CounterPage } from '../features/counter/CounterPage'
import { CreateChartPage } from '../features/create-chart/CreateChartPage'
import { EditGridPage, NewChartPage } from '../features/grid-fit/GridFitPage'
import { ProjectPage } from '../features/projects/ProjectPage'
import { ProjectsPage } from '../features/projects/ProjectsPage'
import { TrackerPage } from '../features/tracker/TrackerPage'
import { I18nProvider } from '../i18n'
import { NoticeProvider } from '../ui/Notice'
import { OutdatedPage } from './OutdatedPage'
import { UpdatePrompt } from './UpdatePrompt'
import { useRoute } from './router'

function Page() {
  const [section, id, page] = useRoute()
  // Keys reset page state when only the id changes.
  if (section === 'calculators') return id === 'yarn' ? <YarnCalculatorPage /> : <CalculatorsPage />
  if (section === 'calculation' && id) return <SavedCalculationPage key={id} id={id} />
  if (section === 'from-picture') return <CreateChartPage key="new" />
  if (section === 'project' && id) {
    if (page === 'from-picture') return <CreateChartPage key={id} projectId={id} />
    if (page === 'yarn') return <YarnCalculatorPage key={id} projectId={id} />
    return page === 'new-chart' ? <NewChartPage key={id} projectId={id} /> : <ProjectPage key={id} projectId={id} />
  }
  if (section === 'chart' && id) {
    if (page === 'cells') return <CellEditorPage key={id} chartId={id} />
    if (page === 'thread') return <CrossStitchPage key={id} chartId={id} />
    return page === 'grid' ? <EditGridPage key={id} chartId={id} /> : <TrackerPage key={id} chartId={id} />
  }
  if (section === 'counter' && id) return <CounterPage key={id} id={id} />
  return <ProjectsPage />
}

export function App() {
  const outdated = useSyncExternalStore(onOutdated, isOutdated)
  return (
    <I18nProvider>
      <NoticeProvider>
        {outdated ? <OutdatedPage /> : <><Page /><UpdatePrompt /></>}
      </NoticeProvider>
    </I18nProvider>
  )
}
