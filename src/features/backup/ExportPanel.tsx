import { useState } from 'react'
import { markExported } from '../../db/repository'
import { exportProject } from '../../db/transfer'
import type { Project } from '../../domain/types'
import { useI18n } from '../../i18n'

const SIZE_LIMIT = 20_000_000

type State =
  | { step: 'idle' | 'preparing' | 'failed' }
  | { step: 'ready'; file: Blob; exportedAt: number; updatedAt: number }

function fileName(project: Project, exportedAt: number): string {
  const name = project.name.replace(/[\\/:*?"<>|\p{Cc}]+/gu, '-').trim() || 'project'
  return `${name} ${new Date(exportedAt).toISOString().slice(0, 10)}.ribbitrows.json`
}

/** Builds the file first, so its exact size is known before it is saved. */
export function ExportPanel({ project }: { project: Project }) {
  const { t, formatSize } = useI18n()
  const [state, setState] = useState<State>({ step: 'idle' })
  // A file built before the latest change is out of date.
  const ready = state.step === 'ready' && state.updatedAt === project.updatedAt ? state : null

  const prepare = async () => {
    setState({ step: 'preparing' })
    try {
      setState({ step: 'ready', updatedAt: project.updatedAt, ...(await exportProject(project.id)) })
    } catch {
      setState({ step: 'failed' })
    }
  }
  const save = async () => {
    if (!ready) return
    const url = URL.createObjectURL(ready.file)
    const link = document.createElement('a')
    link.href = url
    link.download = fileName(project, ready.exportedAt)
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 60_000)
    setState({ step: 'idle' })
    await markExported(project.id, ready.exportedAt)
  }

  return (
    <section className="card">
      <h2>{t('backup')}</h2>
      {state.step === 'failed' && <p className="error" role="alert">{t('exportFailed')}</p>}
      {ready ? (
        <>
          <p>{t('exportSize', { size: formatSize(ready.file.size) })}</p>
          {ready.file.size > SIZE_LIMIT && <p className="error">{t('exportLarge', { limit: formatSize(SIZE_LIMIT) })}</p>}
          <div className="bar">
            <button className="primary" onClick={() => void save()}>{t('saveFile')}</button>
            <button onClick={() => setState({ step: 'idle' })}>{t('cancel')}</button>
          </div>
        </>
      ) : (
        <button disabled={state.step === 'preparing'} onClick={() => void prepare()}>
          {state.step === 'preparing' ? t('preparingExport') : t('exportProject')}
        </button>
      )}
    </section>
  )
}
