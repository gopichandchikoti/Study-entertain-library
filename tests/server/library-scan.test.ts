import assert from 'node:assert/strict'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { startTestServer } from './helpers.js'

const systemError = (code: string): NodeJS.ErrnoException => Object.assign(new Error(`${code}: refused`), { code })

type Listing = { files: { path: string; title: string }[] }

const libraryOf = async (server: Awaited<ReturnType<typeof startTestServer>>): Promise<{ status: number; body: Listing }> => {
  const reply = await fetch(`${server.url}/api/library`, { headers: { cookie: await server.signIn() } })
  return { status: reply.status, body: (await reply.json()) as Listing }
}

test('a folder the server may not open is left out instead of hiding the whole library', async (t) => {
  const server = await startTestServer()
  try {
    await fs.mkdir(path.join(server.root, 'Locked'))
    const readdir = fs.readdir.bind(fs)
    t.mock.method(fs, 'readdir', ((directory: string, options: object) =>
      String(directory).endsWith('Locked')
        ? Promise.reject(systemError('EPERM'))
        : readdir(directory, options as never)) as never)
    const { status, body } = await libraryOf(server)
    assert.equal(status, 200)
    assert.ok(body.files.some((file) => file.path === 'Python/01-intro.md'))
  } finally {
    await server.stop()
  }
})

test('a note deleted during the scan is skipped, and one another program has locked keeps its file name as title', async (t) => {
  const server = await startTestServer()
  try {
    const stat = fs.stat.bind(fs)
    const readFile = fs.readFile.bind(fs)
    t.mock.method(fs, 'stat', ((file: string) =>
      String(file).endsWith('02-loops.md') ? Promise.reject(systemError('ENOENT')) : stat(file)) as never)
    t.mock.method(fs, 'readFile', ((file: string, options: string) =>
      String(file).endsWith('01-intro.md') ? Promise.reject(systemError('EBUSY')) : readFile(file, options as never)) as never)
    const { status, body } = await libraryOf(server)
    assert.equal(status, 200)
    const paths = body.files.map((file) => file.path)
    assert.ok(!paths.includes('Python/02-loops.md'))
    assert.ok(paths.includes('Python/01-intro.md'))
    assert.ok(paths.includes('root-note.md'))
  } finally {
    await server.stop()
  }
})

test('a content folder that is missing altogether is still reported as a problem, not as an empty library', async () => {
  const server = await startTestServer()
  try {
    await fs.rm(server.root, { recursive: true })
    assert.equal((await libraryOf(server)).status, 500)
  } finally {
    await server.stop()
  }
})
