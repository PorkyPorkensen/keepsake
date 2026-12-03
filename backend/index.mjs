import { randomUUID } from 'node:crypto'
import { DynamoDBClient } from '@aws-sdk/client-dynamodb'
import {
  DeleteCommand,
  DynamoDBDocumentClient,
  PutCommand,
  QueryCommand,
  UpdateCommand,
} from '@aws-sdk/lib-dynamodb'

const client = DynamoDBDocumentClient.from(new DynamoDBClient({}))
const categories = new Set(['Study', 'Inspiration', 'Entertainment', 'Financial', 'Gaming', 'Other'])
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

function response(statusCode, body) {
  return { statusCode, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }
}

function parseBookmark(event) {
  if (event.isBase64Encoded || typeof event.body !== 'string' || Buffer.byteLength(event.body, 'utf8') > 8192) return null
  let value
  try {
    value = JSON.parse(event.body)
  } catch {
    return null
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const { url, title, description, category } = value
  if (typeof url !== 'string' || typeof title !== 'string' || typeof description !== 'string' || typeof category !== 'string') return null
  const cleanUrl = url.trim()
  const cleanTitle = title.trim()
  const cleanDescription = description.trim()
  if (!cleanTitle || cleanTitle.length > 120 || cleanDescription.length > 240 || cleanUrl.length > 2048 || /\s/.test(cleanUrl) || !categories.has(category)) return null
  try {
    const parsedUrl = new URL(cleanUrl)
    if (!['http:', 'https:'].includes(parsedUrl.protocol)) return null
  } catch {
    return null
  }
  return { url: cleanUrl, title: cleanTitle, description: cleanDescription, category }
}

function publicBookmark(item) {
  return {
    id: item.bookmarkId,
    url: item.url,
    title: item.title,
    description: item.description,
    category: item.category,
    createdAt: item.createdAt,
  }
}

export function createHandler(db, tableName) {
  return async (event) => {
    const claims = event.requestContext?.authorizer?.jwt?.claims
    const userId = claims?.sub
    if (claims?.token_use !== 'access' || typeof userId !== 'string' || !userId.trim()) {
      return response(401, { message: 'A valid access token is required.' })
    }
    if (!tableName) {
      console.error('BOOKMARKS_TABLE environment variable is not configured.')
      return response(500, { message: 'Server configuration error.' })
    }

    const route = event.routeKey
    const bookmarkId = event.pathParameters?.bookmarkId
    if ((route === 'PUT /bookmarks/{bookmarkId}' || route === 'DELETE /bookmarks/{bookmarkId}') &&
      (typeof bookmarkId !== 'string' || !uuid.test(bookmarkId))) {
      return response(400, { message: 'Invalid bookmark ID.' })
    }

    try {
      if (route === 'GET /bookmarks') {
        const cursor = event.queryStringParameters?.cursor
        if (cursor !== undefined && (typeof cursor !== 'string' || !uuid.test(cursor))) {
          return response(400, { message: 'Invalid pagination cursor.' })
        }
        const result = await db.send(new QueryCommand({
          TableName: tableName,
          KeyConditionExpression: 'userId = :userId',
          ExpressionAttributeValues: { ':userId': userId },
          Limit: 100,
          ...(cursor ? { ExclusiveStartKey: { userId, bookmarkId: cursor } } : {}),
        }))
        return response(200, {
          bookmarks: (result.Items || []).map(publicBookmark),
          nextCursor: result.LastEvaluatedKey?.bookmarkId || null,
        })
      }

      if (route === 'POST /bookmarks') {
        const values = parseBookmark(event)
        if (!values) return response(400, { message: 'Invalid bookmark. Provide an HTTP(S) URL, title, description, and supported category.' })
        const item = { userId, bookmarkId: randomUUID(), ...values, createdAt: new Date().toISOString() }
        await db.send(new PutCommand({
          TableName: tableName, Item: item, ConditionExpression: 'attribute_not_exists(bookmarkId)',
        }))
        return response(201, publicBookmark(item))
      }

      if (route === 'PUT /bookmarks/{bookmarkId}') {
        const values = parseBookmark(event)
        if (!values) return response(400, { message: 'Invalid bookmark. Provide an HTTP(S) URL, title, description, and supported category.' })
        const result = await db.send(new UpdateCommand({
          TableName: tableName,
          Key: { userId, bookmarkId },
          UpdateExpression: 'SET #url = :url, title = :title, description = :description, category = :category',
          ExpressionAttributeNames: { '#url': 'url' },
          ExpressionAttributeValues: { ':url': values.url, ':title': values.title, ':description': values.description, ':category': values.category },
          ConditionExpression: 'attribute_exists(bookmarkId)',
          ReturnValues: 'ALL_NEW',
        }))
        return response(200, publicBookmark(result.Attributes))
      }

      if (route === 'DELETE /bookmarks/{bookmarkId}') {
        await db.send(new DeleteCommand({
          TableName: tableName,
          Key: { userId, bookmarkId },
          ConditionExpression: 'attribute_exists(bookmarkId)',
        }))
        return response(200, { message: 'Bookmark deleted.' })
      }

      return response(404, { message: 'Route not found.' })
    } catch (error) {
      if (error.name === 'ConditionalCheckFailedException' && route !== 'POST /bookmarks') {
        return response(404, { message: 'Bookmark not found.' })
      }
      console.error('Bookmark request failed:', error.name, error.message)
      return response(500, { message: 'Unable to process bookmark request.' })
    }
  }
}

export const handler = createHandler(client, process.env.BOOKMARKS_TABLE)
