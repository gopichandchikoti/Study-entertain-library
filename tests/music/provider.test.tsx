import test from 'node:test'
import assert from 'node:assert/strict'
import * as React from 'react'
import { JSDOM } from 'jsdom'

const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost:4444' })

/** Stands in for the browser's audio element. `broken` makes every song fail the way a missing file does. */
let broken = false
let requested = 0
class FakeAudio extends dom.window.EventTarget {
  paused = true
  currentTime = 0
  duration = 200
  volume = 1
  playbackRate = 1
  preload = ''
  error: { code: number } | null = null
  seekable = { length: 0, end: () => 0 }
  private source = ''
  get src(): string {
    return this.source
  }
  set src(value: string) {
    this.source = value
    this.error = null
    requested += 1
  }
  removeAttribute(): void {
    this.source = ''
  }
  load(): void {}
  play(): Promise<void> {
    this.paused = false
    this.dispatchEvent(new dom.window.Event('play'))
    if (!broken) return Promise.resolve()
    this.error = { code: 4 }
    this.paused = true
    queueMicrotask(() => this.dispatchEvent(new dom.window.Event('error')))
    return Promise.reject(new dom.window.DOMException('no source', 'NotSupportedError'))
  }
  pause(): void {
    this.paused = true
    this.dispatchEvent(new dom.window.Event('pause'))
  }
}

Object.assign(globalThis, {
  React,
  window: dom.window,
  document: dom.window.document,
  location: dom.window.location,
  localStorage: dom.window.localStorage,
  HTMLElement: dom.window.HTMLElement,
  MediaError: { MEDIA_ERR_ABORTED: 1 },
  DOMException: dom.window.DOMException,
  Audio: FakeAudio,
  __API_ORIGIN__: '',
  IS_REACT_ACT_ENVIRONMENT: true,
})
Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true })
dom.window.HTMLMediaElement.prototype.canPlayType = () => 'probably'

const { act, cleanup, renderHook, waitFor } = await import('@testing-library/react')
const { MusicProvider } = await import('../../src/features/music/MusicProvider.js')
const { useMusic } = await import('../../src/features/music/musicContext.js')

const track = (id: string) => ({
  id,
  title: `Song ${id}`,
  artists: ['Singer'],
  album: 'Album',
  albumId: 'a_1',
  year: 2020,
  track: 1,
  disc: 1,
  genre: null,
  language: null,
  cast: [],
  bpm: null,
  duration: 200,
  format: 'mp3',
  size: 1,
  cover: false,
  lyrics: false,
  addedAt: '2026-01-01T00:00:00.000Z',
  loudness: null,
})
const emptyState = { likes: [], plays: [], recent: [], playlists: [], radios: [], community: [] }
const libraryReply = (likes: string[] = []) =>
  new Response(
    JSON.stringify({ tracks: ['s1', 's2', 's3', 's4'].map(track), films: [], pending: 0, state: { ...emptyState, likes } }),
  )
const planReply = () =>
  new Response(
    JSON.stringify({
      mode: 'direct',
      reason: '',
      container: 'mp3',
      videoCodec: null,
      audioCodec: 'copy',
      start: 0,
      duration: 200,
      url: '/s',
    }),
  )
const serve = async (input: RequestInfo | URL): Promise<Response> =>
  String(input).includes('/music/library') ? libraryReply() : planReply()

const openPlayer = () => renderHook(() => useMusic(), { wrapper: ({ children }) => <MusicProvider>{children}</MusicProvider> })
const signIn = async (player: ReturnType<typeof openPlayer>, account: string): Promise<void> => {
  act(() => player.result.current.setAccount(account))
  act(() => player.result.current.ensureLibrary())
  await waitFor(() => assert.equal(player.result.current.status, 'ready'))
}
const fresh = (): void => {
  cleanup()
  dom.window.localStorage.clear()
  broken = false
  requested = 0
}

test('the queue left behind comes back for the same account and is never shown to another one', async () => {
  globalThis.fetch = serve as typeof fetch
  try {
    let player = openPlayer()
    await signIn(player, 'asha')
    await act(async () => player.result.current.playTracks(['s1', 's2'], { start: 0 }))
    assert.equal(player.result.current.track?.id, 's1')
    cleanup() // the page is closed

    player = openPlayer()
    await signIn(player, 'ben')
    assert.equal(player.result.current.track, null, "ben does not see asha's queue")
    assert.equal(player.result.current.queue.items.length, 0)
    cleanup()

    player = openPlayer()
    await signIn(player, 'asha')
    await waitFor(() => assert.equal(player.result.current.queue.items.length, 2))
    assert.equal(player.result.current.playing, false, 'it comes back paused')
  } finally {
    fresh()
  }
})

test('a library reply that arrives after someone else signed in is dropped', async () => {
  const waiting: ((reply: Response) => void)[] = []
  globalThis.fetch = (() => new Promise<Response>((resolve) => waiting.push(resolve))) as typeof fetch
  try {
    const player = openPlayer()
    act(() => player.result.current.setAccount('asha'))
    act(() => player.result.current.ensureLibrary())
    act(() => player.result.current.setAccount(null))
    act(() => player.result.current.setAccount('ben'))
    act(() => player.result.current.ensureLibrary())
    await act(async () => waiting[1](libraryReply(['s2'])))
    await waitFor(() => assert.deepEqual([...player.result.current.likes], ['s2']))
    await act(async () => waiting[0](libraryReply(['s1'])))
    assert.deepEqual([...player.result.current.likes], ['s2'], "asha's likes do not replace ben's")
  } finally {
    fresh()
  }
})

test('with the music drive unplugged and repeat on, playback stops after three songs instead of trying forever', async () => {
  globalThis.fetch = serve as typeof fetch
  try {
    const player = openPlayer()
    await signIn(player, 'asha')
    act(() => player.result.current.cycleRepeat())
    assert.equal(player.result.current.repeat, 'all')
    broken = true
    await act(async () => player.result.current.playTracks(['s1', 's2', 's3', 's4'], { start: 0 }))
    await act(() => new Promise((resolve) => setTimeout(resolve, 3500)))
    assert.equal(requested, 3)
    assert.equal(player.result.current.playing, false)

    broken = false // plugged in again
    await act(async () => player.result.current.toggle())
    await waitFor(() => assert.equal(player.result.current.playing, true))
  } finally {
    fresh()
  }
})
