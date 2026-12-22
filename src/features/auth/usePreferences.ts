import { useCallback, useEffect, useRef, useState } from 'react'
import type { ReadingScale, Theme } from '../../@types'
import { authRequest } from '../../api'
import { readStorage, writeStorage } from '../../utils/storage'

const THEME_KEY = 'study-library:theme'
/** Quick clicks back and forth become one save. */
const SAVE_AFTER_MS = 600

type Preferences = { theme: Theme; readingScale: ReadingScale }

/**
 * The theme and reading size. The browser remembers the theme by itself; with an account, both are read from the account and every change
 * is saved back to it. A change made while the account's settings are still on their way is kept, and saved once they have arrived.
 */
export function usePreferences(userId: string | null) {
  const [preferences, setPreferences] = useState<Preferences>(() => ({
    theme: readStorage(THEME_KEY) === 'light' ? 'light' : 'dark',
    readingScale: 'standard',
  }))
  const latest = useRef(preferences)
  const loaded = useRef(false)
  const chosen = useRef<Partial<Preferences>>({})
  const timer = useRef<number | null>(null)

  const show = useCallback((next: Preferences): void => {
    latest.current = next
    setPreferences(next)
  }, [])

  const cancelSave = useCallback((): boolean => {
    if (timer.current === null) return false
    window.clearTimeout(timer.current)
    timer.current = null
    return true
  }, [])

  const save = useCallback((): void => {
    timer.current = null
    chosen.current = {}
    // A refused save only means the account keeps its old setting; the page already shows the new one.
    void authRequest('/settings', 'PATCH', latest.current, { keepalive: true }).catch(() => undefined)
  }, [])

  const saveSoon = useCallback((): void => {
    cancelSave()
    timer.current = window.setTimeout(save, SAVE_AFTER_MS)
  }, [cancelSave, save])

  useEffect(() => {
    document.documentElement.dataset.theme = preferences.theme
    writeStorage(THEME_KEY, preferences.theme)
  }, [preferences.theme])

  useEffect(() => {
    if (userId === null) return
    const controller = new AbortController()
    authRequest<{ theme: Theme; reading_scale: ReadingScale }>('/settings', 'GET', undefined, { signal: controller.signal })
      .then((settings) => {
        if (controller.signal.aborted) return
        loaded.current = true
        show({ theme: settings.theme, readingScale: settings.reading_scale, ...chosen.current })
        if (Object.keys(chosen.current).length > 0) saveSoon()
      })
      .catch(() => undefined)
    return () => {
      controller.abort()
      cancelSave()
      loaded.current = false
      chosen.current = {}
    }
  }, [userId, cancelSave, saveSoon, show])

  useEffect(() => {
    const leave = (): void => {
      if (cancelSave()) save()
    }
    window.addEventListener('pagehide', leave)
    return () => window.removeEventListener('pagehide', leave)
  }, [cancelSave, save])

  const choose = useCallback(
    (change: Partial<Preferences>): void => {
      show({ ...latest.current, ...change })
      if (userId === null) return
      chosen.current = { ...chosen.current, ...change }
      if (loaded.current) saveSoon()
    },
    [userId, saveSoon, show],
  )

  const toggleTheme = useCallback((): void => choose({ theme: latest.current.theme === 'dark' ? 'light' : 'dark' }), [choose])
  const toggleReadingScale = useCallback(
    (): void => choose({ readingScale: latest.current.readingScale === 'standard' ? 'large' : 'standard' }),
    [choose],
  )
  /** Shows settings the account dialog has already saved. */
  const showSaved = useCallback(
    (theme: Theme, readingScale: ReadingScale): void => {
      cancelSave()
      chosen.current = {}
      show({ theme, readingScale })
    },
    [cancelSave, show],
  )

  return { ...preferences, toggleTheme, toggleReadingScale, showSaved }
}
