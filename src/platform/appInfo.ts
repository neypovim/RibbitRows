export interface AppInfo {
  version: string
}

/** For diagnostics, like storageInfo(). */
export function getAppInfo(): AppInfo {
  return { version: __APP_VERSION__ }
}
