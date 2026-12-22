import test from 'node:test'
import assert from 'node:assert/strict'
import * as React from 'react'
import { JSDOM } from 'jsdom'

const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost:4444' })
Object.assign(globalThis, {
  React,
  window: dom.window,
  document: dom.window.document,
  localStorage: dom.window.localStorage,
  HTMLElement: dom.window.HTMLElement,
  __API_ORIGIN__: '',
  IS_REACT_ACT_ENVIRONMENT: true,
})

const { act, cleanup, renderHook, waitFor } = await import('@testing-library/react')
const { usePreferences } = await import('../../src/features/auth/usePreferences.js')

/** The account's saved settings, with a hold on the reply so a slow connection can be played out. */
function accountServer(saved: { theme: string; reading_scale: string }) {
  let release = (): void => undefined
  const held = new Promise<void>((resolve) => {
    release = resolve
  })
  const writes: unknown[] = []
  globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    if (init?.method === 'PATCH') {
      const body = JSON.parse(String(init.body))
      writes.push(body)
      Object.assign(saved, { theme: body.theme, reading_scale: body.readingScale })
      return new Response(JSON.stringify(body))
    }
    const reply = JSON.stringify(saved)
    await held
    return new Response(reply)
  }) as typeof fetch
  return { saved, writes, release }
}
const pause = (ms: number) => act(() => new Promise((resolve) => setTimeout(resolve, ms)))

test('the theme and reading size chosen in the header are still there after a reload, with one save for quick clicks', async () => {
  dom.window.localStorage.clear()
  const server = accountServer({ theme: 'dark', reading_scale: 'large' })
  server.release()
  let page = renderHook(() => usePreferences('asha'))
  await waitFor(() => assert.equal(page.result.current.readingScale, 'large'))
  for (let click = 0; click < 3; click += 1) act(() => page.result.current.toggleTheme())
  assert.equal(page.result.current.theme, 'light')
  await waitFor(() => assert.deepEqual(server.writes, [{ theme: 'light', readingScale: 'large' }]), { timeout: 2000 })
  cleanup()

  page = renderHook(() => usePreferences('asha'))
  await pause(20)
  assert.equal(page.result.current.theme, 'light')
  cleanup()
})

test('a choice made before the saved settings arrive wins, and the other setting is not lost', async () => {
  dom.window.localStorage.clear()
  const server = accountServer({ theme: 'dark', reading_scale: 'large' })
  const page = renderHook(() => usePreferences('asha'))
  act(() => page.result.current.toggleTheme())
  await pause(700)
  assert.deepEqual(server.writes, [], 'nothing is saved while the reading size is still unknown')
  await act(async () => server.release())
  await waitFor(() => assert.equal(page.result.current.readingScale, 'large'))
  assert.equal(page.result.current.theme, 'light')
  await waitFor(() => assert.deepEqual(server.saved, { theme: 'light', reading_scale: 'large' }), { timeout: 2000 })
  cleanup()
})

test('closing the page straight after a change still saves it, and a guest never sends anything', async () => {
  dom.window.localStorage.clear()
  const server = accountServer({ theme: 'dark', reading_scale: 'standard' })
  server.release()
  const page = renderHook(({ user }: { user: string | null }) => usePreferences(user), {
    initialProps: { user: null as string | null },
  })
  act(() => page.result.current.toggleTheme())
  await pause(700)
  assert.deepEqual(server.writes, [])
  assert.equal(dom.window.localStorage.getItem('study-library:theme'), 'light', 'this browser remembers it')

  page.rerender({ user: 'asha' })
  await waitFor(() => assert.equal(page.result.current.theme, 'dark'))
  act(() => page.result.current.toggleReadingScale())
  act(() => {
    dom.window.dispatchEvent(new dom.window.Event('pagehide'))
  })
  assert.deepEqual(server.writes, [{ theme: 'dark', readingScale: 'large' }])
  cleanup()
})
