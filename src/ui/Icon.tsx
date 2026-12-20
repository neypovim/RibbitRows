const PATHS = {
  back: 'M15 5l-7 7 7 7',
  sliders: 'M4 8h8M18 8h2M4 16h2M12 16h8M15 5.5v5M9 13.5v5',
  undo: 'M9 5L4 10l5 5M4 10h10a5.5 5.5 0 0 1 0 11h-3',
  plus: 'M12 5v14M5 12h14',
  move: 'M12 3v18M3 12h18M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3',
  minus: 'M5 12h14',
  fit: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5',
  target: 'M12 5a7 7 0 1 0 0 14 7 7 0 0 0 0-14M12 2v5M12 17v5M2 12h5M17 12h5',
  check: 'M5 12.5l5 5L19.500 7',
  download: 'M12 4v11M7 10.500l5 5 5-5M5 20h14',
  clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M12 7v5l3 2',
  picture: 'M4 5h16v14H4zM4 16l5-5 4 4 2-2 5 5M15.500 9h.01',
  redo: 'M15 5l5 5-5 5M20 10H10a5.500 5.500 0 0 0 0 11h3',
  hand: 'M8 13V6a1.500 1.500 0 0 1 3 0v5-7a1.500 1.500 0 0 1 3 0v7-5a1.500 1.500 0 0 1 3 0v9a6 6 0 0 1-6 6c-3 0-4-1.500-7-6.500a1.500 1.500 0 0 1 2.500-1.500L8 14.500',
  paint: 'M4 20l1-4L16 5l3 3L8 19zM13.500 7.500l3 3',
  fill: 'M10 4l8 8-7 7-7-7 7-7M4.500 12H18M20.500 15.500c1 1.500 1 3 0 3s-1-1.500 0-3',
  pick: 'M13 6l5 5M15.500 8.500l2-2a2 2 0 0 0-3-3l-2 2M14 7l-9 9-1 4 4-1 9-9',
  calculator: 'M6 3h12v18H6zM9 7h6M9 12h.01M12 12h.01M15 12h.01M9 16.500h.01M12 16.500h.01M15 16.500h.01',
  shrink: 'M6 3l6 6 6-6M6 21l6-6 6 6',
  grow: 'M6 9l6-6 6 6M6 15l6 6 6-6',
  down: 'M5 9l7 7 7-7',
  tools: 'M5 5h5v5H5zM14 5h5v5h-5zM5 14h5v5H5zM14 14h5v5h-5z',
  close: 'M6 6l12 12M18 6L6 18',
  flag: 'M6 21V4h13l-3.5 4.5L19 13H6',
  shield: 'M12 3l8 3v6c0 5-3.500 8-8 9.500C7.500 20 4 17 4 12V6zM8.500 12l2.500 2.500 4.500-5',
}

/** Decorative: the text or label next to it carries the meaning. */
export function Icon({ name, size = 22 }: { name: keyof typeof PATHS; size?: number }) {
  return (
    <svg className="icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  )
}
