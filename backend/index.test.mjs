import test from 'node:test'
import assert from 'node:assert/strict'
import { createHandler } from './index.mjs'

const id = 'a4d5ac21-1b73-40fa-a765-0123456789ab'
const userId = 'cognito-user-a'
const body = JSON.stringify({ url: 'https://example.com', title: 'Example', description: '', category: 'Study', userId: 'other-user' })
const event = (routeKey, extra = {}) => ({ routeKey, requestContext: { authorizer: { jwt: { claims: { sub: userId, token_use: 'access' } } } }, ...extra })
const read = (result) => JSON.parse(result.body)

test('requires an access token subject and table configuration', async () => {
  const db = { send: () => { throw new Error('must not call DynamoDB') } }
  assert.equal((await createHandler(db, 'table')({})).statusCode, 401)
  for (const claims of [{ sub: userId }, { sub: userId, token_use: 'id' }, { sub: '', token_use: 'access' }]) {
    assert.equal((await createHandler(db, 'table')(event('GET /bookmarks', { requestContext: { authorizer: { jwt: { claims } } } }))).statusCode, 401)
  }
  assert.equal((await createHandler(db, '')(event('GET /bookmarks'))).statusCode, 500)
})

test('creates a bookmark using only the verified subject', async () => {
  let input
  const handler = createHandler({ send: async (command) => { input = command.input; return {} } }, 'table')
  const result = await handler(event('POST /bookmarks', { body }))
  assert.equal(result.statusCode, 201)
  assert.equal(input.Item.userId, userId)
  assert.equal(input.Item.title, 'Example')
  assert.equal(input.ConditionExpression, 'attribute_not_exists(bookmarkId)')
  assert.equal(read(result).id, input.Item.bookmarkId)
  assert.equal(read(result).userId, undefined)
})

test('queries only the user partition and scopes pagination to that partition', async () => {
  let input
  const handler = createHandler({ send: async (command) => { input = command.input; return { Items: [], LastEvaluatedKey: { userId, bookmarkId: id } } } }, 'table')
  const result = await handler(event('GET /bookmarks', { queryStringParameters: { cursor: id } }))
  assert.equal(result.statusCode, 200)
  assert.deepEqual(input.ExclusiveStartKey, { userId, bookmarkId: id })
  assert.equal(input.ExpressionAttributeValues[':userId'], userId)
  assert.equal(read(result).nextCursor, id)
  assert.equal((await handler(event('GET /bookmarks', { queryStringParameters: { cursor: 'bad' } }))).statusCode, 400)
})

test('updates and deletes only keys for the authenticated user', async () => {
  let input
  const handler = createHandler({ send: async (command) => {
    input = command.input
    return { Attributes: { userId, bookmarkId: id, url: 'https://example.com', title: 'Example', description: '', category: 'Study', createdAt: '2026-01-01T00:00:00Z' } }
  } }, 'table')
  const params = { pathParameters: { bookmarkId: id }, body }
  assert.equal((await handler(event('PUT /bookmarks/{bookmarkId}', params))).statusCode, 200)
  assert.deepEqual(input.Key, { userId, bookmarkId: id })
  assert.equal(input.ConditionExpression, 'attribute_exists(bookmarkId)')
  assert.equal((await handler(event('DELETE /bookmarks/{bookmarkId}', params))).statusCode, 200)
  assert.deepEqual(input.Key, { userId, bookmarkId: id })
  assert.equal((await handler(event('DELETE /bookmarks/{bookmarkId}', { pathParameters: { bookmarkId: 'bad' } }))).statusCode, 400)
})

test('rejects invalid input without calling DynamoDB', async () => {
  const handler = createHandler({ send: () => { throw new Error('must not call DynamoDB') } }, 'table')
  for (const invalid of ['{', JSON.stringify({ url: 'javascript:alert(1)', title: 'x', description: '', category: 'Study' }), JSON.stringify({ url: 'https://example.com', title: ' ', description: '', category: 'Study' }), JSON.stringify({ url: 'https://example.com', title: 'x', description: '', category: 'Invalid' }), 'x'.repeat(8193)]) {
    assert.equal((await handler(event('POST /bookmarks', { body: invalid }))).statusCode, 400)
  }
})

test('reports missing items and database failures', async () => {
  const missing = createHandler({ send: async () => { const error = new Error('missing'); error.name = 'ConditionalCheckFailedException'; throw error } }, 'table')
  assert.equal((await missing(event('DELETE /bookmarks/{bookmarkId}', { pathParameters: { bookmarkId: id } }))).statusCode, 404)
  const failed = createHandler({ send: async () => { throw new Error('database unavailable') } }, 'table')
  assert.equal((await failed(event('GET /bookmarks'))).statusCode, 500)
})
