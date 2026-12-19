import { useEffect, useRef, useState } from 'react'
import type { Converted, ConvertSettings, Mode } from '../../domain/convert/convert'
import type { Pixels } from '../../domain/grid/warp'
import { Converter } from '../../platform/converter'

/** Waits for a pause in typing or sliding. */
const DELAY = 120

export interface Preview extends Converted {
  settings: ConvertSettings
}

/**
 * Converts the picture again after every change. The last preview stays until the next one is ready.
 * `getSettings` gets the mode that suits the picture, which is known a moment after the picture.
 */
export function usePreview(pixels: Pixels | null, getSettings: (suggested: Mode) => ConvertSettings | null) {
  const converter = useRef<Converter | null>(null)
  const requested = useRef<ConvertSettings | null>(null)
  const [preview, setPreview] = useState<Preview | null>(null)
  const [failed, setFailed] = useState(false)
  const [suggested, setSuggested] = useState<Mode | null>(null)
  const settings = suggested && getSettings(suggested)

  useEffect(() => {
    setPreview(null)
    setFailed(false)
    setSuggested(null)
    if (!pixels) return
    const current = new Converter(
      (result) => requested.current && setPreview({ ...result, settings: requested.current }),
      () => setFailed(true),
      undefined,
      setSuggested,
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

  return { preview, failed, suggested, current: preview !== null && JSON.stringify(preview.settings) === key }
}
