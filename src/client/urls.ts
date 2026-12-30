/**
 * This deployment serves the DSH Web GUI behind a path prefix
 * (`https://host/app/fn-deepseek-harness`), so an absolute path like
 * `/companion-pet-assets/...` would resolve to the origin root and 404.
 * Resolve all plugin URLs against document.baseURI instead.
 */
export function withBase(path: string): string {
  if (typeof document === 'undefined' || typeof document.baseURI !== 'string') return path
  try {
    return new URL(path.replace(/^\/+/, ''), document.baseURI).toString()
  } catch {
    return path
  }
}

export const apiUrl = (path: string): string => withBase(path)
export const assetUrl = (path: string): string => withBase(path)
