import test from 'node:test'
import assert from 'node:assert/strict'
import { deleteCloudBookmark, listBookmarks, saveCloudBookmark } from './bookmarkApi.js'

const item = { id: 'one', url: 'https://example.com', title: 'Example', description: '', category: 'Study', createdAt: '2026-01-01T00:00:00Z' }

test('loads every page using the access token', async (t) => {
  const calls = []
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    calls.push({ url, options })
    return { ok: true, json: async () => calls.length === 1
      ? { bookmarks: [item], nextCursor: 'next' }
      : { bookmarks: [{ ...item, id: 'two' }], nextCursor: null } }
  })
  const bookmarks = await listBookmarks('test-token')
  assert.equal(bookmarks.length, 2)
  assert.equal(calls[0].options.headers.Authorization, 'Bearer test-token')
  assert.match(calls[1].url, /\?cursor=next$/)
})

test('rejects repeated cursors, invalid pages, and unauthorized requests', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => ({ ok: true, json: async () => ({ bookmarks: [], nextCursor: 'same' }) }))
  await assert.rejects(listBookmarks('token'), /repeated pagination cursor/)
  globalThis.fetch.mock.mockImplementation(async () => ({ ok: true, json: async () => ({ bookmarks: [], nextCursor: 1 }) }))
  await assert.rejects(listBookmarks('token'), /invalid bookmark list/)
  globalThis.fetch.mock.mockImplementation(async () => ({ ok: false, status: 401 }))
  await assert.rejects(listBookmarks('token'), /not authorized/)
  await assert.rejects(listBookmarks(''), /Sign in again/)
})

test('creates, edits, and deletes through the API', async (t) => {
  const calls = []
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    calls.push({ url, options })
    return { ok: true, json: async () => item }
  })
  const values = { url: item.url, title: item.title, description: item.description, category: item.category }
  assert.deepEqual(await saveCloudBookmark('token', values), item)
  await saveCloudBookmark('token', values, item.id)
  await deleteCloudBookmark('token', item.id)
  assert.deepEqual(calls.map((call) => call.options.method), ['POST', 'PUT', 'DELETE'])
  assert.equal(calls[0].options.headers['Content-Type'], 'application/json')
  assert.deepEqual(JSON.parse(calls[0].options.body), values)
  assert.match(calls[1].url, /\/bookmarks\/one$/)
})
