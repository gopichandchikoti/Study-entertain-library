import { useCallback, useEffect, useRef, useState } from 'react'
import { readStorage, readStoredSet, writeStoredSet } from '../../utils/storage'

type MarkName = 'bookmarks' | 'completed'

const storageKey = (name: MarkName, userId: string | null): string => `study-library:${name}${userId ? `:${userId}` : ''}`

/** One stored set of note paths, kept in step with other tabs of this browser. */
function useMarkSet(key: string) {
  const [marks, setMarks] = useState<ReadonlySet<string>>(() => readStoredSet(key))
  const latest = useRef<ReadonlySet<string>>(marks)

  useEffect(() => {
    // `key` is null when the whole storage was cleared.
    const follow = (event: StorageEvent): void => {
      if (event.key !== key && event.key !== null) return
      latest.current = readStoredSet(key)
      setMarks(latest.current)
    }
    window.addEventListener('storage', follow)
    return () => window.removeEventListener('storage', follow)
  }, [key])

  /** Changes start from what is stored now, so a mark made in another tab is never written away. */
  const change = useCallback(
    (update: (marks: Set<string>) => void): void => {
      // Nothing readable in storage (it may be blocked): carry on from what is in memory.
      const next = readStorage(key) === null ? new Set(latest.current) : readStoredSet(key)
      update(next)
      latest.current = next
      writeStoredSet(key, next)
      setMarks(next)
    },
    [key],
  )

  return [marks, change] as const
}

const toggle =
  (path: string) =>
  (marks: Set<string>): void => {
    if (!marks.delete(path)) marks.add(path)
  }

/** Bookmarks and completed notes. They live in this browser, per account, and do not follow the person to another device. */
export function useMarks(userId: string | null) {
  const [bookmarks, changeBookmarks] = useMarkSet(storageKey('bookmarks', userId))
  const [completed, changeCompleted] = useMarkSet(storageKey('completed', userId))

  const toggleBookmark = useCallback((path: string): void => changeBookmarks(toggle(path)), [changeBookmarks])
  const toggleCompleted = useCallback((path: string): void => changeCompleted(toggle(path)), [changeCompleted])
  const markCompleted = useCallback(
    (path: string): void => {
      if (!completed.has(path)) changeCompleted((marks) => marks.add(path))
    },
    [completed, changeCompleted],
  )

  return { bookmarks, completed, toggleBookmark, toggleCompleted, markCompleted }
}
