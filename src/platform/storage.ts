/** Asks the browser not to clear our data. It may refuse. */
export async function requestPersistence(): Promise<boolean> {
  try {
    return (await navigator.storage?.persist?.()) ?? false
  } catch {
    return false
  }
}

export async function isPersisted(): Promise<boolean> {
  try {
    return (await navigator.storage?.persisted?.()) ?? false
  } catch {
    return false
  }
}

export interface StorageInfo {
  /** Whether the browser can be asked to keep our data at all. */
  supported: boolean
  persisted: boolean
  /** Of everything the app stores, also its offline files. Browsers only give rough numbers, or none. */
  usageBytes: number | null
  quotaBytes: number | null
}

/** For diagnostics. Only reads, so it never makes the browser ask the user. */
export async function storageInfo(): Promise<StorageInfo> {
  const estimate = async (): Promise<StorageEstimate> => {
    try {
      return (await navigator.storage?.estimate?.()) ?? {}
    } catch {
      return {}
    }
  }
  const [persisted, { usage, quota }] = await Promise.all([isPersisted(), estimate()])
  return { supported: typeof navigator.storage?.persist === 'function', persisted, usageBytes: usage ?? null, quotaBytes: quota ?? null }
}
