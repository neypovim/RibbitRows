import { useRef, useState } from 'react'
import { importProject, keepBoth, takeImported, type ImportConflict } from '../../db/transfer'
import { ensureProjectThumbnails } from '../../db/thumbnails'
import { TransferError } from '../../domain/transfer/format'
import type { Project } from '../../domain/types'
import { useI18n, type MessageKey } from '../../i18n'
import { requestPersistence } from '../../platform/storage'
import { Icon } from '../../ui/Icon'
import { useNotify } from '../../ui/Notice'
import { clearHistory } from '../tracker/undo'
import { ConflictDialog, type ConflictChoice } from './ConflictDialog'

const messages: Record<TransferError['code'], MessageKey> = {
  invalid: 'importInvalid',
  newer: 'importNewer',
  exists: 'importExists',
  changed: 'importChanged',
}

export function ImportButton({ onImported }: { onImported: () => void }) {
  const { t } = useI18n()
  const notify = useNotify()
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [conflict, setConflict] = useState<ImportConflict | null>(null)

  const fail = (error: unknown) => notify(t(error instanceof TransferError ? messages[error.code] : 'importFailed'))
  const finish = async ({ id, name }: Pick<Project, 'id' | 'name'>) => {
    void ensureProjectThumbnails(id)
    notify(t('imported', { name }))
    await requestPersistence()
    onImported()
  }

  const load = async (file: File) => {
    setBusy(true)
    try {
      const result = await importProject(file)
      if (result.status === 'conflict') setConflict(result.conflict)
      else if (result.status === 'same') notify(t('importSame'))
      else await finish(result.project)
    } catch (error) {
      fail(error)
    } finally {
      setBusy(false)
    }
  }

  const resolve = async (choice: ConflictChoice) => {
    if (!conflict) return
    setBusy(true)
    try {
      const { name } = conflict.bundle.project
      if (choice === 'mine') {
        notify(t('keptMine'))
      } else if (choice === 'imported') {
        // Undo steps of the replaced version must not be applied to the imported one.
        for (const chartId of await takeImported(conflict)) clearHistory(chartId)
        await finish(conflict.bundle.project)
      } else {
        await finish(await keepBoth(conflict, t('copyName', { name })))
      }
    } catch (error) {
      fail(error)
    } finally {
      setConflict(null)
      setBusy(false)
    }
  }

  return (
    <>
      <button className="outline" disabled={busy} onClick={() => input.current?.click()}><Icon name="download" />{t('importProject')}</button>
      <input
        ref={input}
        hidden
        type="file"
        accept=".json,application/json"
        onChange={(e) => {
          const file = e.target.files?.[0]
          // Cleared, so choosing the same file again still triggers a change.
          e.target.value = ''
          if (file) void load(file)
        }}
      />
      {conflict && <ConflictDialog conflict={conflict} busy={busy} onChoose={(choice) => void resolve(choice)} />}
    </>
  )
}
