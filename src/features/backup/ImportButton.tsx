import { useRef, useState } from 'react'
import { importProject } from '../../db/transfer'
import { TransferError } from '../../domain/transfer/format'
import { useI18n, type MessageKey } from '../../i18n'
import { requestPersistence } from '../../platform/storage'
import { useNotify } from '../../ui/Notice'

const messages: Record<TransferError['code'], MessageKey> = {
  invalid: 'importInvalid',
  newer: 'importNewer',
  exists: 'importExists',
}

export function ImportButton({ onImported }: { onImported: () => void }) {
  const { t } = useI18n()
  const notify = useNotify()
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)

  const load = async (file: File) => {
    setBusy(true)
    try {
      const project = await importProject(file)
      notify(t('imported', { name: project.name }))
      await requestPersistence()
      onImported()
    } catch (error) {
      notify(t(error instanceof TransferError ? messages[error.code] : 'importFailed'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <button disabled={busy} onClick={() => input.current?.click()}>{t('importProject')}</button>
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
    </>
  )
}
