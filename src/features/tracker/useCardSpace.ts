import { useLayoutEffect, useState, type RefObject } from 'react'

/** Enough for the number of the row, two lines of text and the button that dismisses it. */
const MIN_WIDTH = 240
const MIN_HEIGHT = 88

/** Whether the free part of the panel has room for a card. Its content does not matter, so a long text never changes the answer. */
export function useCardSpace(space: RefObject<HTMLElement | null>): boolean {
  const [fits, setFits] = useState(false)
  useLayoutEffect(() => {
    const element = space.current
    if (!element) return
    const measure = () => setFits(element.clientWidth >= MIN_WIDTH && element.clientHeight >= MIN_HEIGHT)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [space])
  return fits
}
