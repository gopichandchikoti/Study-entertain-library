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

const { act, cleanup, renderHook } = await import('@testing-library/react')
const { resolveRelativePath } = await import('../../src/features/study/fileDisplay.js')
const { useMarks } = await import('../../src/features/study/useMarks.js')

const KEY = 'study-library:bookmarks:reader'
const stored = (): string[] => JSON.parse(dom.window.localStorage.getItem(KEY) ?? '[]')

test('pictures and links open from notes in folders named like "C# basics", "100% Java" or "What is it?"', () => {
  assert.equal(resolveRelativePath('C# basics/01 intro.md', './img/loop.png'), 'C# basics/img/loop.png')
  assert.equal(resolveRelativePath('100% Java/a.md', 'b.md'), '100% Java/b.md')
  assert.equal(resolveRelativePath('What is it?/a.md', '../Python/b.md#part'), 'Python/b.md')
  assert.equal(resolveRelativePath('Python/a.md', 'C%23%20basics.md'), 'Python/C# basics.md')
  assert.equal(resolveRelativePath('Python/a.md', 'https://example.com/x'), null)
})

test('bookmarks made in two open tabs are both kept', () => {
  dom.window.localStorage.clear()
  const first = renderHook(() => useMarks('reader'))
  const second = renderHook(() => useMarks('reader'))
  act(() => first.result.current.toggleBookmark('a.md'))
  act(() => second.result.current.toggleBookmark('b.md'))
  assert.deepEqual(stored().sort(), ['a.md', 'b.md'])
  act(() => second.result.current.toggleBookmark('a.md'))
  assert.deepEqual(stored(), ['b.md'], 'removing one made in the other tab works too')
  cleanup()
})

test('a bookmark made in another tab appears here without a reload', () => {
  dom.window.localStorage.clear()
  const here = renderHook(() => useMarks('reader'))
  dom.window.localStorage.setItem(KEY, '["elsewhere.md"]')
  act(() => {
    dom.window.dispatchEvent(new dom.window.StorageEvent('storage', { key: KEY, newValue: '["elsewhere.md"]' }))
  })
  assert.ok(here.result.current.bookmarks.has('elsewhere.md'))
  cleanup()
})
