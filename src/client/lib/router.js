const ID = /^[\w-]+$/
const INDEX = /^\d+$/

/** `?setlist=<id>&tune=<index>` on the tune form: it was opened from that tune in that setlist. */
const fromSetlist = (q) =>
  ID.test(q.get('setlist') ?? '') && INDEX.test(q.get('tune') ?? '') ? { from: { setlistId: q.get('setlist'), index: Number(q.get('tune')) } } : {}

/** `?tune=<index>&arrangement=<id>` on a setlist: open that tune (index among the tunes, as in lib/setlist-position.js). */
const openTune = (q) =>
  INDEX.test(q.get('tune') ?? '') && ID.test(q.get('arrangement') ?? '')
    ? { open: { index: Number(q.get('tune')), arrangementId: q.get('arrangement') } }
    : {}

/** `?setlist=<id>&title=<text>` on the new-tune form: started from a setlist's search, so the tune is added to it. */
const addingTo = (q) =>
  ID.test(q.get('setlist') ?? '') ? { addTo: q.get('setlist'), title: (q.get('title') ?? '').trim().slice(0, 200) } : {}

const ROUTES = [
  [/^\/$/, () => ({ name: 'arrangements', id: null })],
  [/^\/arrangements\/new$/, (m, q) => ({ name: 'arrangement-edit', id: null, ...addingTo(q) })],
  [/^\/arrangements\/([\w-]+)\/edit$/, (m, q) => ({ name: 'arrangement-edit', id: m[1], ...fromSetlist(q) })],
  [/^\/arrangements\/([\w-]+)$/, (m) => ({ name: 'arrangements', id: m[1] })],
  [/^\/setlists$/, () => ({ name: 'setlists', archived: false })],
  [/^\/setlists\/archived$/, () => ({ name: 'setlists', archived: true })],
  [/^\/setlists\/([\w-]+)$/, (m, q) => ({ name: 'setlist', id: m[1], ...openTune(q) })],
  [/^\/preferences$/, () => ({ name: 'preferences' })],
]

export function matchRoute(hash) {
  const [path, query = ''] = (hash.replace(/^#/, '') || '/').split('?')
  const params = new URLSearchParams(query)
  for (const [pattern, build] of ROUTES) {
    const m = path.match(pattern)
    if (m) return build(m, params)
  }
  return { name: 'not-found' }
}

/** The hash without its `?…` part: the page itself, not what it was asked to open. */
export const withoutQuery = (hash) => hash.split('?')[0]

/** The tune form's link; `from` ({ setlistId, index }) when the tune was opened in a setlist. */
export const editTuneHref = (arrangementId, from = null) =>
  `#/arrangements/${arrangementId}/edit${from ? `?setlist=${from.setlistId}&tune=${from.index}` : ''}`

/** The new-tune form, from a setlist's search: `title` prefilled, and Save adds the tune to the setlist. */
export const newTuneHref = (setlistId, title = '') =>
  `#/arrangements/new?setlist=${setlistId}${title.trim() ? `&title=${encodeURIComponent(title.trim())}` : ''}`

/** Where the tune form goes on Save or Cancel: back to that tune in the setlist it was opened from, else the tune. */
export const afterEditPath = (arrangementId, from = null) =>
  from ? `/setlists/${from.setlistId}?tune=${from.index}&arrangement=${arrangementId}` : `/arrangements/${arrangementId}`

/**
 * Back from editing `opening` ({ index, arrangementId }, a tune in a setlist): the tune's own page when the setlist
 * is gone (404) or no longer has the tune, else null (show it in the setlist).
 */
export const tunePageInstead = (opening, { status, tuneFound = true } = {}) =>
  opening && (status === 404 || !tuneFound) ? `#/arrangements/${opening.arrangementId}` : null

export const navigate = (path) => {
  location.hash = path
}

/** Leaves a form for `path` without leaving the form in history, so Back skips it. */
export const leaveForm = (path) => location.replace(`#${path}`)
