import { useRef, type ReactNode } from 'react'
import {
  CROSS_STITCH, CROSS_STITCH_LIMITS, evaluateCrossStitch,
  type CountLine, type CrossStitchEvaluation, type CrossStitchField, type CrossStitchForm, type ThreadEstimate,
} from '../../domain/calc/crossStitch'
import { showCode } from '../../domain/cells/threads'
import { useI18n, type Translate } from '../../i18n'
import './calculators.css'
import './crossStitch.css'
import { DecimalField } from './fields'

interface Props {
  form: CrossStitchForm
  setForm: (form: CrossStitchForm) => void
  lines: CountLine[]
  /** Above the form: where this is, and what there is to know about it. */
  header: ReactNode
  /** Instead of the results, if there are no crosses. */
  empty: ReactNode
  /** Below the total. */
  actions?: ReactNode
}

const MAIN: CrossStitchField[] = ['fabricCount', 'over', 'strands', 'waste', 'skeinMeters']

/** One number if both ends look the same. */
const range = (from: string, to: string) => (from === to ? from : `${from}–${to}`)

/** The form and its results. Where the crosses come from is up to the page. */
export function CrossStitchCalculator({ form, setForm, lines, header, empty, actions }: Props) {
  const { forCraft, language } = useI18n()
  const t = forCraft('embroidery')
  const results = useRef<HTMLElement>(null)
  const evaluation = evaluateCrossStitch(form, lines)
  const { wrong, threads, total } = evaluation
  const field = (name: CrossStitchField) => (
    <DecimalField key={name} label={t(`cross_${name}`)} value={form[name]} wrong={wrong.includes(name)} onChange={(value) => setForm({ ...form, [name]: value })} />
  )

  return (
    <main className="page calculator cross-stitch">
      <header className="calculator-head">
        {header}
        <p className="note">{t('crossStitchOnly')}</p>
      </header>

      <div className="calculator-form">
        <section className="card">
          <h2>{t('fabricAndThread')}</h2>
          <div className="fields">{MAIN.map(field)}</div>
          <p className="muted">{t('fabricHint')}</p>
          <details className="piece">
            <summary>{t('additional')}{wrong.includes('skeinStrands') && <span className="todo">{t('checkField')}</span>}</summary>
            <div className="piece-body">{field('skeinStrands')}</div>
          </details>
        </section>
      </div>

      <section ref={results} className="card results" aria-labelledby="results-title">
        <h2 id="results-title">{t('threadToBuy')}</h2>
        <Results form={form} lines={lines} evaluation={evaluation} empty={empty} />
        {actions && <div className="calculator-actions">{actions}</div>}
      </section>

      {threads && threads.length > 0 && (
        <button type="button" className="result-bar" onClick={() => results.current?.scrollIntoView({ block: 'start' })}>
          <strong>{t('skeins', { n: total.upper.toLocaleString(language) })}</strong>
          <span>{t('roughEstimate')}</span>
        </button>
      )}
    </main>
  )
}

function Results({ form, lines, evaluation: { wrong, threads, total }, empty }: { form: CrossStitchForm; lines: CountLine[]; evaluation: CrossStitchEvaluation; empty: ReactNode }) {
  const { t, language } = useI18n()
  if (!threads)
    return (
      <div role="status">
        <p>{t('checkFields')}</p>
        <ul className="missing">
          {wrong.map((name) => {
            const { min, max, whole } = CROSS_STITCH_LIMITS[name]
            return <li key={name}>{t(whole ? 'wholeRange' : 'anyRange', { name: t(`cross_${name}`), min, max })}</li>
          })}
        </ul>
      </div>
    )
  if (threads.length === 0) return <>{empty}</>
  const number = (n: number) => n.toLocaleString(language)
  return (
    <>
      <p><strong className="rough">{t('roughEstimate')}</strong></p>
      <p>{t('upperIsUsed')}</p>
      <p className="muted">{t('rangeHint', { waste: form.waste.trim(), extra: CROSS_STITCH.extraPercent })}</p>
      <ul className="thread-results">
        {threads.map((thread) => <ThreadResult key={thread.lines[0]} thread={thread} lines={lines} />)}
      </ul>
      {threads.length > 1 && threads.some((x) => !x.thread) && <p className="muted">{t('withoutCodes')}</p>}
      <div className="total strong" role="group" aria-label={t('totalToBuy')}>
        <p>{t('totalToBuy')}</p>
        <p className="total-skeins">{t('skeins', { n: number(total.upper) })}</p>
        <p>{t('skeinRange', { n: range(number(total.lower), number(total.upper)) })}</p>
      </div>
    </>
  )
}

/** The name of a color, or its place in the list. Nothing if its code says enough. */
function lineName(t: Translate, line: CountLine, i: number): string | null {
  return line.name || (line.thread && !line.color ? null : t('colourName', { n: i + 1 }))
}

function ThreadResult({ thread: { lines: places, thread, crosses, lower, upper }, lines }: { thread: ThreadEstimate; lines: CountLine[] }) {
  const { t, language } = useI18n()
  const number = (n: number) => n.toLocaleString(language)
  // Rounded up, so that a few crosses do not look like no thread at all.
  const meters = (n: number) => (Math.ceil(n * 10) / 10).toLocaleString(language)
  const names = places.flatMap((i) => lineName(t, lines[i]!, i) ?? []).join(', ')
  return (
    <li>
      <span className="thread-colours">
        {places.map((i) => lines[i]!.color && <span key={i} className="thread-colour" style={{ background: lines[i]!.color }} />)}
      </span>
      <div>
        <strong>{thread ? t('threadWithCode', { code: showCode(thread) }) : names}</strong>
        {thread && names && <span>{names}</span>}
        <span className="muted">{t('crossCount', { n: number(crosses) })}</span>
        <span className="muted">{t('metersFromSkein', { n: range(meters(lower.meters), meters(upper.meters)) })}</span>
        {lower.skeins !== upper.skeins && <span className="muted">{t('skeinRange', { n: range(number(lower.skeins), number(upper.skeins)) })}</span>}
      </div>
      <strong className="thread-skeins">{t('skeins', { n: number(upper.skeins) })}</strong>
    </li>
  )
}
