const API_URL = 'https://slopfu144g.execute-api.us-east-1.amazonaws.com'

async function request(path, token, options = {}) {
  if (!token) throw new Error('Your session has expired. Sign in again.')
  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
    },
  })
  if (!response.ok) {
    if (response.status === 401 || response.status === 403) throw new Error('Your session was not authorized. Sign in again.')
    throw new Error(`Bookmark request failed (HTTP ${response.status}). Please try again.`)
  }
  return response.json()
}

function isBookmark(item) {
  if (!item || !['id', 'url', 'title', 'description', 'category', 'createdAt'].every((key) => typeof item[key] === 'string')) return false
  try {
    return ['http:', 'https:'].includes(new URL(item.url).protocol) && !Number.isNaN(Date.parse(item.createdAt))
  } catch {
    return false
  }
}

export async function listBookmarks(token, signal) {
  const bookmarks = []
  const cursors = new Set()
  let cursor = null
  do {
    const query = cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''
    const page = await request(`/bookmarks${query}`, token, { signal })
    if (!Array.isArray(page.bookmarks) || !page.bookmarks.every(isBookmark) ||
      !(page.nextCursor === null || (typeof page.nextCursor === 'string' && page.nextCursor.length > 0))) {
      throw new Error('The server returned an invalid bookmark list.')
    }
    bookmarks.push(...page.bookmarks)
    cursor = page.nextCursor
    if (cursor && cursors.has(cursor)) throw new Error('The server returned a repeated pagination cursor.')
    if (cursor) cursors.add(cursor)
  } while (cursor)
  return bookmarks.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
}

export async function saveCloudBookmark(token, values, id) {
  const bookmark = await request(id ? `/bookmarks/${encodeURIComponent(id)}` : '/bookmarks', token, {
    method: id ? 'PUT' : 'POST',
    body: JSON.stringify(values),
  })
  if (!isBookmark(bookmark)) throw new Error('The server returned an invalid bookmark. Reload to check whether it was saved.')
  return bookmark
}

export async function deleteCloudBookmark(token, id) {
  await request(`/bookmarks/${encodeURIComponent(id)}`, token, { method: 'DELETE' })
}
