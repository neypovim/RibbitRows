import { parseProject, serializeProject } from '../domain/transfer/format'
import type { Project } from '../domain/types'
import { addBundle, readBundle } from './repository'

export async function exportProject(projectId: string): Promise<{ file: Blob; exportedAt: number }> {
  const bundle = await readBundle(projectId)
  // Tied to the exported content, so a change made while the file is built still counts as unexported.
  const exportedAt = Math.max(Date.now(), bundle.project.updatedAt)
  return { file: await serializeProject(bundle, exportedAt), exportedAt }
}

export async function importProject(file: Blob): Promise<Project> {
  const { bundle, exportedAt } = parseProject(await file.text())
  await addBundle(bundle, exportedAt)
  return bundle.project
}
