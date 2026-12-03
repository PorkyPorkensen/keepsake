import { useEffect, useMemo, useState } from 'react'
import { useAuth } from 'react-oidc-context'
import { getSignOutUrl } from './auth.js'
import { deleteCloudBookmark, listBookmarks, saveCloudBookmark } from './bookmarkApi.js'
import './App.css'

const STORAGE_KEY = 'keepsake.bookmarks.v1'
const categoryIcons = new Map([
  ['Study', 'study'],
  ['Inspiration', 'inspiration'],
  ['Entertainment', 'entertainment'],
  ['Financial', 'financial'],
  ['Gaming', 'gaming'],
  ['Other', 'bookmark'],
])
const examples = [
  { id: 'example-1', url: 'https://developer.mozilla.org/', title: 'MDN Web Docs', description: 'The place to go for all things web development.', category: 'Study', createdAt: '2026-01-03T12:00:00Z' },
  { id: 'example-2', url: 'https://aws.amazon.com/architecture/', title: 'AWS Architecture Center', description: 'Ideas and best practices for building on AWS.', category: 'Study', createdAt: '2026-01-02T12:00:00Z' },
  { id: 'example-3', url: 'https://www.awwwards.com/', title: 'Awwwards', description: 'A little inspiration for the next great idea.', category: 'Inspiration', createdAt: '2026-01-01T12:00:00Z' },
]
const emptyForm = { url: '', title: '', description: '', category: 'Other' }

function Icon({ name, size = 20 }) {
  const paths = {
    bookmark: <path d="M6 3.75h12a1 1 0 0 1 1 1v15.5l-7-4-7 4V4.75a1 1 0 0 1 1-1Z" />,
    study: <><path d="M12 6.5C9.5 4.5 6.5 4.5 3.5 5.5v13c3-1 6-1 8.5 1 2.5-2 5.5-2 8.5-1v-13c-3-1-6-1-8.5 1Z" /><path d="M12 6.5v13" /></>,
    inspiration: <><path d="M9 18h6M10 21h4M8 14.5c-1.2-1-2-2.6-2-4.5a6 6 0 0 1 12 0c0 1.9-.8 3.5-2 4.5-.7.6-1 1.1-1 1.5H9c0-.4-.3-.9-1-1.5Z" /></>,
    entertainment: <><rect x="3.5" y="5" width="17" height="14" rx="2" /><path d="m10 9 5 3-5 3V9Z" /></>,
    financial: <><path d="M12 3v18M16 7.5c-.7-1-2.1-1.5-4-1.5-2.4 0-4 1.1-4 3s1.6 2.6 4 3 4 1.2 4 3-1.6 3-4 3c-1.9 0-3.3-.6-4-1.5" /></>,
    gaming: <><path d="M7.5 8h9c2.2 0 3.3 1.4 3.8 3.5l.8 3.7c.5 2.3-1.5 3.6-3.1 2l-2.5-2.3h-7L6 17.2c-1.6 1.6-3.6.3-3.1-2l.8-3.7C4.2 9.4 5.3 8 7.5 8Z" /><path d="M7 10.5v3M5.5 12h3M16.5 11.5h.01M18 13h.01" /></>,
    grid: <><rect x="3.5" y="3.5" width="7" height="7" rx="1.5" /><rect x="13.5" y="3.5" width="7" height="7" rx="1.5" /><rect x="3.5" y="13.5" width="7" height="7" rx="1.5" /><rect x="13.5" y="13.5" width="7" height="7" rx="1.5" /></>,
    search: <><circle cx="10.5" cy="10.5" r="6.5" /><path d="m15.5 15.5 4 4" /></>,
    plus: <path d="M12 5v14M5 12h14" />,
    arrow: <path d="M7 17 17 7M8 7h9v9" />,
    edit: <><path d="m4 16-.5 4.5L8 20 19 9a2.1 2.1 0 0 0-3-3L4 16Z" /><path d="m14.5 7.5 3 3" /></>,
    trash: <><path d="M4.5 7h15M9 7V4h6v3m-9 0 1 13h10l1-13M10 10v7m4-7v7" /></>,
    folder: <path d="M3.5 6.5A1.5 1.5 0 0 1 5 5h4l2 2h8a1.5 1.5 0 0 1 1.5 1.5v9a1.5 1.5 0 0 1-1.5 1.5H5a1.5 1.5 0 0 1-1.5-1.5Z" />,
  }
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>
}

function readBookmarks() {
  try {
    const stored = localStorage.getItem(STORAGE_KEY)
    if (stored === null) return { bookmarks: examples, error: '' }
    const bookmarks = JSON.parse(stored)
    if (!Array.isArray(bookmarks) || !bookmarks.every((item) =>
      item && ['id', 'url', 'title', 'description', 'category', 'createdAt'].every((key) => typeof item[key] === 'string') &&
      isSafeUrl(item.url) && !Number.isNaN(Date.parse(item.createdAt)),
    )) throw new Error('Invalid bookmark data')
    return { bookmarks, error: '' }
  } catch (error) {
    console.error('Could not read local bookmarks:', error)
    return { bookmarks: [], error: 'Your browser storage could not be read. Your saved data has not been changed. Check your browser settings and reload.' }
  }
}

function isSafeUrl(value) {
  try {
    return ['http:', 'https:'].includes(new URL(value).protocol)
  } catch {
    return false
  }
}

function normalizeUrl(value) {
  const trimmed = value.trim()
  if (!trimmed || /\s/.test(trimmed)) return null

  const hasHttpScheme = /^https?:\/\//i.test(trimmed)
  const hasScheme = /^[a-z][a-z\d+.-]*:/i.test(trimmed)
  const hasHostPort = /^(?:localhost|[^/:?#]+\.[^/:?#]+):\d+(?:[/?#]|$)/i.test(trimmed)
  if (!hasHttpScheme && hasScheme && !hasHostPort) return null

  const url = hasHttpScheme ? trimmed : `https://${trimmed}`
  return isSafeUrl(url) ? url : null
}

function BookmarkForm({ bookmark, onSave, onCancel, busy }) {
  const [form, setForm] = useState(bookmark || emptyForm)
  const [error, setError] = useState('')

  function update(event) {
    setForm({ ...form, [event.target.name]: event.target.value })
  }

  function submit(event) {
    event.preventDefault()
    const url = normalizeUrl(form.url)
    if (!url) {
      setError('Enter a valid website address, such as example.com or https://example.com. Only HTTP and HTTPS are supported.')
      return
    }
    if (!form.title.trim()) {
      setError('Please enter a title for your bookmark.')
      return
    }
    setError('')
    onSave({
      url,
      title: form.title.trim(),
      description: form.description.trim(),
      category: form.category,
    })
  }

  return (
    <section className="form-panel" aria-labelledby="form-heading">
      <div className="form-heading">
        <div><p className="eyebrow">YOUR COLLECTION</p><h2 id="form-heading">{bookmark ? 'Edit bookmark' : 'Save something good'}</h2></div>
        <button type="button" className="text-button" onClick={onCancel} disabled={busy}>Cancel</button>
      </div>
      <form onSubmit={submit}>
        <div className="form-grid">
          <label>Website URL <span>Required</span><input name="url" type="text" inputMode="url" required placeholder="example.com" value={form.url} onChange={update} autoFocus /></label>
          <label>Title <span>Required</span><input name="title" required maxLength={120} placeholder="Give it a name" value={form.title} onChange={update} /></label>
          <label>Category <select name="category" value={form.category} onChange={update}>
            {bookmark && !categoryIcons.has(bookmark.category) && <option value={bookmark.category}>{bookmark.category || '(Empty category)'} (previous category)</option>}
            {[...categoryIcons.keys()].map((name) => <option key={name} value={name}>{name}</option>)}
          </select></label>
          <label>Description <span>Optional</span><input name="description" maxLength={240} placeholder="A little note about this link" value={form.description} onChange={update} /></label>
        </div>
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="form-actions"><button className="primary-button" type="submit" disabled={busy}>{busy ? 'Saving...' : bookmark ? 'Save changes' : 'Save bookmark'} <Icon name="arrow" size={16} /></button></div>
      </form>
    </section>
  )
}

function App() {
  const auth = useAuth()
  const identity = auth.isAuthenticated ? `cloud:${auth.user?.profile.sub || 'unknown'}` : 'local'
  return <BookmarkApp key={identity} auth={auth} />
}

function BookmarkApp({ auth }) {
  const cloud = auth.isAuthenticated
  const token = auth.user?.access_token
  const [authActionError, setAuthActionError] = useState('')
  const [initial] = useState(readBookmarks)
  const [bookmarks, setBookmarks] = useState(() => cloud ? [] : initial.bookmarks)
  const [storageError, setStorageError] = useState(() => cloud ? '' : initial.error)
  const [busy, setBusy] = useState(false)
  const [reload, setReload] = useState(0)
  const [loadResult, setLoadResult] = useState(null)
  const currentLoad = cloud && loadResult?.token === token && loadResult?.reload === reload ? loadResult : null
  const loading = cloud && !currentLoad
  const loaded = !cloud || currentLoad?.status === 'success'
  const loadError = currentLoad?.status === 'error' ? currentLoad.message : ''
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState(null)
  const [editing, setEditing] = useState(null)
  const [showForm, setShowForm] = useState(false)

  useEffect(() => {
    if (!cloud) return
    const controller = new AbortController()
    listBookmarks(token, controller.signal).then((items) => {
      if (!controller.signal.aborted) {
        setBookmarks(items)
        setLoadResult({ token, reload, status: 'success' })
      }
    }).catch((error) => {
      if (!controller.signal.aborted) {
        console.error('Could not load cloud bookmarks:', error)
        setLoadResult({ token, reload, status: 'error', message: error.message || 'Could not load bookmarks. Please try again.' })
      }
    })
    return () => controller.abort()
  }, [cloud, token, reload])

  async function signIn() {
    setAuthActionError('')
    try {
      await auth.signinRedirect()
    } catch (error) {
      console.error('Could not start sign-in:', error)
      setAuthActionError('Could not start sign-in. Check your connection and Cognito settings, then try again.')
    }
  }

  async function signOut() {
    setAuthActionError('')
    try {
      await auth.removeUser()
      window.location.assign(getSignOutUrl())
    } catch (error) {
      console.error('Could not sign out:', error)
      setAuthActionError('Could not complete sign-out. Please try again.')
    }
  }

  const categories = useMemo(() => [...new Set(bookmarks.map((item) => item.category))].sort((a, b) => a.localeCompare(b)), [bookmarks])
  const filtered = bookmarks.filter((item) => {
    const matchesCategory = category === null || item.category === category
    const term = search.trim().toLowerCase()
    return matchesCategory && [item.title, item.description, item.category, item.url].some((value) => value.toLowerCase().includes(term))
  })

  function persist(next) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
      setBookmarks(next)
      setStorageError('')
      return true
    } catch (error) {
      console.error('Could not save local bookmarks:', error)
      setStorageError('Your changes could not be saved in this browser. Check your browser storage settings and try again.')
      return false
    }
  }

  async function saveBookmark(values) {
    if (busy) return
    if (cloud) {
      setBusy(true)
      setStorageError('')
      try {
        const saved = await saveCloudBookmark(token, values, editing?.id)
        setBookmarks((current) => editing ? current.map((item) => item.id === editing.id ? saved : item) : [saved, ...current])
        setShowForm(false)
        setEditing(null)
        setCategory(null)
        setSearch('')
      } catch (error) {
        console.error('Could not save cloud bookmark:', error)
        setStorageError(error.message || 'Could not save the bookmark. Please try again.')
      } finally {
        setBusy(false)
      }
      return
    }
    const next = editing
      ? bookmarks.map((item) => item.id === editing.id ? { ...item, ...values } : item)
      : [{ ...values, id: crypto.randomUUID(), createdAt: new Date().toISOString() }, ...bookmarks]
    if (persist(next)) {
      setShowForm(false)
      setEditing(null)
      setCategory(null)
      setSearch('')
    }
  }

  async function deleteBookmark(item) {
    if (busy) return
    if (!window.confirm(`Delete "${item.title}"? This cannot be undone.`)) return
    const next = bookmarks.filter((bookmark) => bookmark.id !== item.id)
    if (cloud) {
      setBusy(true)
      setStorageError('')
      try {
        await deleteCloudBookmark(token, item.id)
        setBookmarks(next)
        if (category === item.category && !next.some((bookmark) => bookmark.category === category)) setCategory(null)
      } catch (error) {
        console.error('Could not delete cloud bookmark:', error)
        setStorageError(error.message || 'Could not delete the bookmark. Please try again.')
      } finally {
        setBusy(false)
      }
    } else if (persist(next) && category === item.category && !next.some((bookmark) => bookmark.category === category)) setCategory(null)
  }

  function openForm(item = null) {
    setEditing(item)
    setShowForm(true)
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a className="brand" href="#main" aria-label="Keepsake home"><span className="brand-mark"><Icon name="bookmark" size={19} /></span><span>keepsake<span className="brand-dot">.</span></span></a>
        <p className="sidebar-label">YOUR SPACE</p>
        <nav aria-label="Bookmark categories">
          <button className={`nav-item ${category === null ? 'active' : ''}`} onClick={() => setCategory(null)} aria-pressed={category === null}><Icon name="grid" size={18} /><span>All bookmarks</span><span className="nav-count">{bookmarks.length}</span></button>
          <div className="sidebar-label category-label">COLLECTIONS <Icon name="folder" size={15} /></div>
          {categories.length === 0 && <p className="no-categories">Categories appear here when you save a bookmark.</p>}
          {categories.map((name, index) => <button key={name} className={`nav-item category-item ${category === name ? 'active' : ''}`} onClick={() => setCategory(name)} aria-pressed={category === name}><span className={`category-dot dot-${index % 4}`} /><span>{name}</span><span className="nav-count">{bookmarks.filter((item) => item.category === name).length}</span></button>)}
        </nav>
        <div className="sidebar-bottom"><span className="status-dot" /> {cloud ? 'Cloud collection' : 'Local preview'} <p>{cloud ? 'Bookmarks are stored in your AWS account.' : 'Your bookmarks stay in this browser.'}</p></div>
      </aside>

      <main id="main" className="main-content">
        <header className="topbar">
          <span>YOUR PERSONAL CORNER OF THE INTERNET</span>
          <div className="auth-controls">
            {auth.isLoading ? <span>CHECKING SIGN-IN...</span> : auth.isAuthenticated
              ? <><span className="auth-identity">Signed in{auth.user?.profile.email ? ` as ${auth.user.profile.email}` : ''}</span><button className="auth-button" onClick={signOut} disabled={busy}>Sign out</button></>
              : <button className="auth-button" onClick={signIn}>Sign in</button>}
          </div>
        </header>
        <div className="content">
          <div className="intro">
            <div><p className="eyebrow"><span className="sparkle">✳</span> A LITTLE SPACE FOR GOOD FINDS</p><h1>Your internet,<br /><em>beautifully</em> organized.</h1><p className="intro-copy">A home for the links you love. Save them now, find them whenever.</p></div>
            <button className="primary-button add-button" onClick={() => openForm()} disabled={auth.isLoading || loading || busy || !loaded || (!cloud && Boolean(initial.error))}><Icon name="plus" size={18} /> Add bookmark</button>
          </div>

          <div className="local-notice"><span className="notice-icon"><Icon name="bookmark" size={16} /></span><p>{cloud ? <><strong>Cloud collection.</strong> Bookmarks are saved to your account. Your local preview is separate and hasn’t been imported.</> : <><strong>Local preview.</strong> Bookmarks stay in this browser and aren’t private to an account. Sign in to use your separate cloud collection.</>}</p><span className="notice-tag">{cloud ? 'CLOUD MODE' : 'LOCAL PREVIEW'}</span></div>
          {(auth.error || authActionError) && <p className="storage-error" role="alert">{authActionError || 'Sign-in could not be completed. Check your Cognito app client settings and try again.'}</p>}
          {(loadError || storageError) && <div className="storage-error" role="alert">{loadError || storageError}{cloud && !loaded && !loading && <button className="text-button" onClick={() => setReload((value) => value + 1)}>Retry loading</button>}</div>}
          {showForm && <BookmarkForm key={editing?.id || 'new'} bookmark={editing} onSave={saveBookmark} onCancel={() => { setShowForm(false); setEditing(null) }} busy={busy} />}

          <section aria-labelledby="bookmarks-heading">
            <div className="collection-heading"><div><p className="eyebrow">THE GOOD STUFF</p><h2 id="bookmarks-heading">{category === null ? 'All bookmarks' : category} <span className="heading-count">{filtered.length}</span></h2></div><label className="search-box"><Icon name="search" size={18} /><span className="sr-only">Search bookmarks</span><input type="search" placeholder="Search your bookmarks..." value={search} onChange={(event) => setSearch(event.target.value)} /><span className="search-hint">SEARCH</span></label></div>
            {loading || auth.isLoading ? <p role="status">Loading bookmarks...</p> : cloud && !loaded ? <p>Bookmarks could not be loaded.</p> : filtered.length > 0 ? <div className="bookmark-grid">
              {filtered.map((item, index) => <article className="bookmark-card" key={item.id}>
                <div className="card-top"><span className={`site-icon site-${index % 4}`}><Icon name={categoryIcons.get(item.category) || 'bookmark'} size={19} /></span><span className="card-actions"><button type="button" onClick={() => openForm(item)} aria-label={`Edit ${item.title}`} disabled={busy || (!cloud && Boolean(initial.error))}><Icon name="edit" size={17} /></button><button type="button" onClick={() => deleteBookmark(item)} aria-label={`Delete ${item.title}`} disabled={busy || (!cloud && Boolean(initial.error))}><Icon name="trash" size={17} /></button></span></div>
                <a className="card-title" href={item.url} target="_blank" rel="noopener noreferrer">{item.title} <Icon name="arrow" size={16} /></a>
                <p className="card-url">{new URL(item.url).hostname}</p>
                <p className="card-description">{item.description || 'No description added yet.'}</p>
                <div className="card-footer"><span className="category-pill">{item.category}</span><span>{new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' }).format(new Date(item.createdAt))}</span></div>
              </article>)}
            </div> : <div className="empty-state"><span className="empty-icon"><Icon name="bookmark" size={24} /></span><h3>Nothing here just yet.</h3><p>{search || category !== null ? 'Try another search or choose a different collection.' : 'Save your first bookmark and start your collection.'}</p>{(search || category !== null) && <button className="text-button" onClick={() => { setSearch(''); setCategory(null) }}>Clear filters</button>}</div>}
          </section>
          <footer className="footer"><span>MADE FOR THE THINGS WORTH KEEPING.</span><nav aria-label="Privacy and account"><a href="/privacy.html">Privacy policy</a><a href="/privacy.html#account-deletion">Request account deletion</a></nav><span>YOUR LITTLE CORNER OF THE WEB ✳</span></footer>
        </div>
      </main>
    </div>
  )
}

export default App
