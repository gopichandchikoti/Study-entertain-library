import { promises as fs, type Dirent, type Stats } from 'node:fs'
import path from 'node:path'

export const pathExists = (candidate: string): Promise<boolean> =>
  fs.access(candidate).then(
    () => true,
    () => false,
  )

/** A folder's entries. A subfolder that cannot be read is empty; the root (`isRoot`) failing is a real problem and throws. */
export const readFolder = (directory: string, isRoot: boolean): Promise<Dirent[]> =>
  fs.readdir(directory, { withFileTypes: true }).catch((error: unknown) => {
    if (!isRoot && isSkippable(error)) return []
    throw error
  })

const SKIPPABLE_CODES = new Set(['EACCES', 'EPERM', 'ENOENT', 'EBUSY'])

/** While listing a folder tree: something the server may not open, or that was removed or locked meanwhile, is left out. */
export const isSkippable = (error: unknown): boolean => SKIPPABLE_CODES.has((error as NodeJS.ErrnoException)?.code ?? '')

/** File details for a listing, or null when the file has gone or cannot be opened. */
export const statOrSkip = (absolutePath: string): Promise<Stats | null> =>
  fs.stat(absolutePath).catch((error: unknown) => {
    if (isSkippable(error)) return null
    throw error
  })

/** The first free name for a new file: `name.ext`, then `name-2.ext`, `name-3.ext` and so on. */
export const uniqueLocalPath = async (absolutePath: string): Promise<string> => {
  const extension = path.extname(absolutePath)
  const stem = extension ? absolutePath.slice(0, -extension.length) : absolutePath
  let candidate = absolutePath
  for (let suffix = 2; await pathExists(candidate); suffix += 1) candidate = `${stem}-${suffix}${extension}`
  return candidate
}
