import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { createApp } from '../../server/app.js'
import { loadServerConfig } from '../../server/config/index.js'

/** What someone types into Render when it asks for the settings marked `sync: false`. */
const TYPED: Record<string, string> = {
  SUPABASE_URL: 'https://example.supabase.co',
  SUPABASE_SERVICE_ROLE_KEY: 'test-key',
  LIBRARY_ACCESS_PASSWORD: 'a long test password',
  AUTH_PUBLIC_ORIGIN: 'https://study-library.onrender.com',
}

/** The environment Render builds from render.yaml. Settings left empty are the ones a person did not fill in. */
const renderEnvironment = (blueprint: string): NodeJS.ProcessEnv => {
  const env: NodeJS.ProcessEnv = {}
  for (const [, key, kind, value] of blueprint.matchAll(/- key: (\w+)\r?\n\s+(value|sync|generateValue): '?([^'\r\n]*)'?/g)) {
    if (kind === 'value') env[key] = value
    else if (kind === 'generateValue') env[key] = `generated-by-render-${key}-`.padEnd(44, 'x')
    else if (TYPED[key]) env[key] = TYPED[key]
  }
  return env
}

const get = (port: number, target: string, headers: Record<string, string>): Promise<number | undefined> =>
  new Promise((resolve, reject) => {
    http
      .get({ host: '127.0.0.1', port, path: target, headers }, (reply) => {
        reply.resume()
        resolve(reply.statusCode)
      })
      .on('error', reject)
  })

test('the server starts with the settings in render.yaml and answers visitors who come through the HTTPS proxy', async () => {
  const env = renderEnvironment(await readFile(new URL('../../render.yaml', import.meta.url), 'utf8'))
  const folder = await mkdtemp(path.join(os.tmpdir(), 'study-render-'))
  const { app, close } = await createApp(
    loadServerConfig({ ...env, STUDY_CONTENT_DIR: folder, WATCH_CATALOG_DIR: folder, PERSONAL_DB_PATH: path.join(folder, 'db') }),
  )
  const server = await new Promise<http.Server>((resolve) => {
    const listening = app.listen(0, '127.0.0.1', () => resolve(listening))
  })
  try {
    const { port } = server.address() as AddressInfo
    assert.equal(await get(port, '/api/health', {}), 200, "Render's own health probe")
    assert.equal(await get(port, '/api/auth/session', { 'x-forwarded-proto': 'https' }), 200)
    assert.equal(await get(port, '/api/auth/session', { 'x-forwarded-proto': 'http' }), 426)
    assert.equal(
      await get(port, '/api/library', { 'x-forwarded-proto': 'https' }),
      401,
      'nothing is readable without the password',
    )
  } finally {
    server.closeAllConnections()
    await new Promise<void>((resolve) => server.close(() => resolve()))
    close()
    await rm(folder, { recursive: true, force: true })
  }
})

test('a missing public address stops the server with a message that names the setting', () => {
  const env = { NODE_ENV: 'production', AUTH_MODE: 'owner', LIBRARY_ACCESS_PASSWORD: 'x' }
  assert.throws(() => loadServerConfig(env), /AUTH_PUBLIC_ORIGIN must be/)
  assert.throws(
    () => loadServerConfig({ ...env, AUTH_PUBLIC_ORIGIN: 'study-library.onrender.com' }),
    /AUTH_PUBLIC_ORIGIN must be/,
  )
})
