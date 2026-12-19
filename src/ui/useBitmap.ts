import { useEffect, useState } from 'react'

export function useBitmap(blob: Blob | undefined): { bitmap: ImageBitmap | null; failed: boolean } {
  const [state, setState] = useState<{ bitmap: ImageBitmap | null; failed: boolean }>({ bitmap: null, failed: false })

  useEffect(() => {
    setState({ bitmap: null, failed: false })
    if (!blob) return
    let active = true
    let loaded: ImageBitmap | null = null
    createImageBitmap(blob).then(
      (bitmap) => {
        if (!active) return bitmap.close()
        loaded = bitmap
        setState({ bitmap, failed: false })
      },
      () => active && setState({ bitmap: null, failed: true }),
    )
    return () => {
      active = false
      loaded?.close()
    }
  }, [blob])

  return state
}
