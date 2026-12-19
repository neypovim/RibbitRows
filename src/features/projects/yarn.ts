const YARNS = ['mustard', 'coral', 'sage'] as const

/** Taken from the id, so a project keeps its colour on every device without storing it. */
export function yarnOf(projectId: string): (typeof YARNS)[number] {
  let hash = 0
  for (const c of projectId) hash = (hash * 31 + c.charCodeAt(0)) >>> 0
  return YARNS[hash % YARNS.length]!
}
