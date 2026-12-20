import { useLiveQuery } from 'dexie-react-hooks'
import { useRef, useState } from 'react'
import { paths } from '../../app/router'
import { db } from '../../db/db'
import { findPart, stitchSpan, type Part } from '../../domain/calc/parts'
import { counterGrid, counterState, hasStarted, partNews } from '../../domain/progress/counter'
import { openMarks } from '../../domain/progress/marks'
import { finishRow, isFinished, removeStitch } from '../../domain/progress/progress'
import type { Counter, Progress, Project } from '../../domain/types'
import { useI18n } from '../../i18n'
import { useWakeLock } from '../../platform/useWakeLock'
import { Icon } from '../../ui/Icon'
import { ProgressLine } from '../../ui/ProgressLine'
import { Controls } from '../tracker/Controls'
import { MarkBanner } from '../tracker/MarkBanner'
import { MarksDialog } from '../tracker/MarksDialog'
import { NumberBlock } from '../tracker/NumberBlock'
import { useSteps } from '../tracker/useSteps'
import '../tracker/tracker.css'
import { CounterDialog } from './CounterDialog'
import { PartDialog, useNewsTitle } from './PartNote'
import './counter.css'

export function CounterPage({ id }: { id: string }) {
  const { t } = useI18n()
  const data = useLiveQuery(async () => {
    const counter = await db.counters.get(id)
    const progress = await db.progress.get(id)
    const project = counter && (await db.projects.get(counter.projectId))
    const source = counter?.source
    const calculation = source && (await db.calculations.get(source.calculationId))
    const part = calculation && !calculation.kind ? findPart(calculation.inputs, source) : 'unknown'
    return counter && progress && project ? { counter, progress, project, part } : null
  }, [id])
  if (data === undefined) return <p className="page">{t('loading')}</p>
  if (data === null) return <p className="page">{t('notFound')} <a href={paths.home}>{t('projects')}</a></p>
  return <Counting {...data} />
}

/** The current row in large numbers, with the buttons of the page of a chart. */
function Counting({ counter, progress, project, part }: { counter: Counter; progress: Progress; project: Project; part: ReturnType<typeof findPart> }) {
  const { forCraft } = useI18n()
  const t = forCraft(project.craft)
  const [editing, setEditing] = useState(false)
  const [showMarks, setShowMarks] = useState(false)
  const [showNote, setShowNote] = useState(false)
  const newsTitle = useNewsTitle()
  const news = typeof part === 'object' ? partNews(counter, part, progress) : null
  const numbers = useRef<HTMLDivElement>(null)
  const marks = counter.marks ?? []
  const steps = useSteps(counter.id, marks)
  const { dismissed, passed } = steps
  useWakeLock()

  const { row, rows, stitches, side, finished, fraction } = counterState(counter, progress)
  // A counter without an end stops at the largest number of rows.
  const full = isFinished(progress, counterGrid(counter))
  const open = finished ? [] : openMarks(marks, dismissed, row)
  // The stitches of a shaped part are only to read: they are never counted.
  const shaped = typeof part === 'object' && part.stitches === undefined && !stitches ? part : null
  const span = shaped && stitchSpan(shaped)
  const info = shaped && (span === null ? t('partCastOn', { castOn: shaped.castOn }) : t('partStitches', { stitches: span }))
  const direction = side && (side === 'right' ? `← ${t('rightSide')}` : `→ ${t('wrongSide')}`)
  return (
    <main className="tracker counting">
      <header className="tracker-head">
        <a className="round" href={paths.project(project.id)} aria-label={t('back')} title={t('back')}><Icon name="back" /></a>
        <div>
          <h1>{counter.name}</h1>
          <p>{project.name}</p>
        </div>
        <button className="round labelled" onClick={() => setShowMarks(true)}><Icon name="flag" />{t('marks')}</button>
        <button className="round" aria-label={t('editCounter')} title={t('editCounter')} onClick={() => setEditing(true)}><Icon name="sliders" /></button>
      </header>

      <p className="status sr-only" aria-live="polite">
        {finished ? t('chartFinished') : (
          <>
            {stitches
              ? t('position', { row, done: stitches.done, total: stitches.total })
              : rows === undefined ? t('markRow', { row }) : t('cardRow', { row, total: rows })}
            {direction && ` · ${direction}`}
          </>
        )}
      </p>

      {info && <p className="sr-only">{info}</p>}

      <div className={news ? 'count-body with-note' : 'count-body'}>
        <div className="count-main">
          <div ref={numbers} className={info ? 'count-numbers with-info' : 'count-numbers'}>
            <div className={stitches ? 'counters' : 'counters single'}>
              <NumberBlock tone="lime" label={t('counterRow')} value={row} total={rows === undefined ? undefined : t('ofTotal', { total: rows })} />
              {stitches && <NumberBlock tone="cream" label={t('counterStitch')} value={stitches.next} total={t('ofTotal', { total: stitches.total })} />}
            </div>
            <div className="tracker-line">
              <p className={info && !direction ? 'one-line' : undefined} aria-hidden="true">
                {finished ? <strong>{t('chartFinished')}</strong> : (
                  <>
                    {/* One line has space for two of them. The complete rows can also be told from the current one. */}
                    <span>{direction || info}</span>
                    <span>{direction && info ? info : stitches ? t('doneInRow', { done: stitches.done, total: stitches.total }) : t('rowsDone', { done: progress.completedRows.length })}</span>
                  </>
                )}
              </p>
              {fraction !== null && <ProgressLine fraction={fraction} label={counter.name} />}
            </div>
          </div>
          {/* One line here: what it means, and the choice, are in a dialog. */}
          {news && <button className="count-note" aria-haspopup="dialog" onClick={() => setShowNote(true)}><span>{newsTitle(news)}</span><Icon name="down" /></button>}
        </div>
        <div className="count-actions">
          {/* Has its space as long as there are marks, so that no button moves when one is shown. */}
          {marks.length > 0 && (
            <div className="count-mark" aria-live="polite">
              {(open.length > 0 || passed.length > 0) && (
                <MarkBanner
                  // Other marks start with one line again.
                  key={`${row} ${open.map((m) => m.id).join()} ${passed.join()}`}
                  card
                  cover={numbers}
                  t={t}
                  row={row}
                  open={open}
                  marks={marks}
                  passed={passed}
                  onDismiss={() => steps.dismiss(row)}
                />
              )}
            </div>
          )}
          {stitches ? <Controls t={t} steps={steps} finished={full} /> : (
            // Every row has a number of stitches of its own, so there are none to count.
            <div className="controls rows-only">
              <button className="add" onClick={() => void steps.change(finishRow)} disabled={full}>{t('addRow')}</button>
              <button className="undo" aria-label={t('undo')} title={t('undo')} onClick={() => void steps.undo()} disabled={!steps.undoable}><Icon name="undo" size={28} /></button>
              <button className="remove" onClick={() => void steps.change(removeStitch)} disabled={!hasStarted(progress)}>{t('removeRow')}</button>
            </div>
          )}
        </div>
      </div>
      {showMarks && <MarksDialog owner={counter} currentRow={row} onClose={() => setShowMarks(false)} />}
      {showNote && news && <PartDialog counter={counter} progress={progress} part={part as Part} onClose={() => setShowNote(false)} />}
      {editing && <CounterDialog projectId={project.id} edited={{ counter, progress }} onClose={() => setEditing(false)} />}
    </main>
  )
}
