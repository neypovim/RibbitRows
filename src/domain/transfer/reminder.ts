import type { LocalState, Project } from '../types'

const REMIND_AFTER = 14 * 24 * 60 * 60 * 1000

/** Unexported changes, and the last export (or creation) was over 14 days ago. */
export function needsBackup(project: Project, local: LocalState, now: number): boolean {
  const changed = local.lastExportedAt === null || project.updatedAt > local.lastExportedAt
  return changed && now - (local.lastExportedAt ?? project.createdAt) > REMIND_AFTER && now >= local.reminderSnoozedUntil
}
