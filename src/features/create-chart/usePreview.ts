import { useEffect, useRef, useState } from 'react'
import type { Converted, ConvertSettings } from '../../domain/convert/convert'
import type { Pixels } from '../../domain/grid/warp'
import { Converter } from '../../platform/converter'

/** Waits for a pause in typing or sliding. */
const DELAY = 120

export interface Preview extends Converted {
  settings: ConvertSettings
}

/** Converts the picture again after every change. The last preview stays until the next one is ready. */
export function usePreview(pixels: Pixels | null, settings: ConvertSettings | null) {
  const converter = useRef<Converter | null>(null)
  const requested = useRef<ConvertSettings | null>(null)
  const [preview, setPreview] = useState<Preview | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    setPreview(null)
    setFailed(false)
    if (!pixels) return
    const current = new Converter(
      (result) => requested.current && setPreview({ ...result, settings: requested.current }),
      () => setFailed(true),
    )
    current.setPicture(pixels)
    converter.current = current
    return () => {
      current.close()
      converter.current = null
    }
  }, [pixels])

  const key = JSON.stringify(settings)
  useEffect(() => {
    if (!pixels || !settings) return
    const timer = setTimeout(() => {
      requested.current = settings
      converter.current?.convert(settings)
    }, DELAY)
    return () => clearTimeout(timer)
    // The key stands for the settings, which are a new object every time.
  }, [pixels, key])

  return { preview, failed, current: preview !== null && JSON.stringify(preview.settings) === key }
}
