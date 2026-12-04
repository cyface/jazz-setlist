import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api, OfflineError, saveActiveSetlistsOffline } from './api.js'
import { connection } from './connection.svelte.js'
import { readCopy, savedSetlist } from './offline.js'

const memory = () => {
  const data = new Map()
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, String(v)), removeItem: (k) => data.delete(k) }
}
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

const user = { id: 'u1', email: 'u1@example.com', preferences: { sound: true } }
const gig = {
  id: 's1',
  name: 'Gig',
  showDate: '2026-11-14',
  venue: null,
  notes: null,
  archivedAt: null,
  updatedAt: '2026-11-14T10:00:00Z',
  items: [{ id: 'i1', kind: 'tune', label: null, arrangement: { id: 'a1', title: 'Blue Bossa', tempo: 150 } }],
}
const old = { ...gig, id: 's0', archivedAt: '2026-11-01T00:00:00Z' }

/** Answers like the API, or fails like a dropped network when `down`. */
let down = false
const server = vi.fn(async (url) => {
  if (down) throw new TypeError('Failed to fetch')
  const path = url.replace(/^\/api/, '')
  if (path === '/me') return json({ user })
  if (path === '/setlists') return json({ setlists: [gig, old].map(({ items, ...s }) => ({ ...s, tuneCount: items.length })) })
  if (path === '/setlists/s1') return json({ setlist: gig })
  if (path === '/setlists/s0') return json({ setlist: old })
  return json({ error: 'Not found' }, 404)
})

beforeEach(() => {
  down = false
  connection.offline = false
  vi.stubGlobal('localStorage', memory())
  vi.stubGlobal('fetch', server)
})
afterEach(() => vi.unstubAllGlobals())

describe('api offline fallback', () => {
  it('saves the user and active setlists while online, then serves them offline', async () => {
    await api.me()
    await saveActiveSetlistsOffline()
    expect(readCopy().me.id).toBe('u1')
    expect(savedSetlist('s1').items[0].arrangement.title).toBe('Blue Bossa')
    expect(savedSetlist('s0')).toBeNull() // archived

    down = true
    expect((await api.me()).id).toBe('u1')
    expect((await api.getSetlist('s1')).items[0].arrangement.tempo).toBe(150)
    expect((await api.listSetlists()).map((s) => s.id)).toEqual(['s1'])
    expect(connection.offline).toBe(true)
  })

  it('reports being back online after the next response', async () => {
    down = true
    await expect(api.listArrangements()).rejects.toBeInstanceOf(OfflineError)
    expect(connection.offline).toBe(true)
    down = false
    await api.me()
    expect(connection.offline).toBe(false)
  })

  it('gives up on a read that hangs (a network that connects but passes nothing) and uses the saved copy', async () => {
    await api.me()
    await saveActiveSetlistsOffline()
    server.mockImplementationOnce(async (_url, init) => {
      expect(init.signal).toBeInstanceOf(AbortSignal)
      throw new DOMException('The operation timed out.', 'TimeoutError')
    })
    expect((await api.getSetlist('s1')).name).toBe('Gig')
    expect(connection.offline).toBe(true)
  })

  it('does not time out writes', async () => {
    server.mockImplementationOnce(async (_url, init) => {
      expect(init.signal).toBeUndefined()
      return json({ setlist: gig })
    })
    await api.updateSetlist('s1', { name: 'Gig' })
  })

  it('uploads a document as form data and puts the changed tune in the saved setlists', async () => {
    await api.me()
    await saveActiveSetlistsOffline()
    const documents = [{ id: 'd1', arrangementId: 'a1', type: 'arrangement', name: 'chart.pdf' }]
    server.mockImplementationOnce(async (url, init) => {
      expect(url).toBe('/api/arrangements/a1/documents')
      expect(init.method).toBe('POST')
      expect(init.headers).toBeUndefined() // the browser adds the multipart content type and boundary
      expect(init.body).toBeInstanceOf(FormData)
      expect(init.body.get('type')).toBe('arrangement')
      expect(init.body.get('file').name).toBe('chart.pdf')
      return json({ arrangement: { id: 'a1', title: 'Blue Bossa', tempo: 150, documents } }, 201)
    })
    const saved = await api.uploadDocument('a1', new File(['%PDF'], 'chart.pdf', { type: 'application/pdf' }), 'arrangement')
    expect(saved.documents).toEqual(documents)
    expect(savedSetlist('s1').items[0].arrangement.documents).toEqual(documents)
  })

  it('still fails offline when nothing was saved', async () => {
    down = true
    await expect(api.me()).rejects.toBeInstanceOf(OfflineError)
    await expect(api.getSetlist('s1')).rejects.toBeInstanceOf(OfflineError)
  })

  it('does not hide server errors behind the saved copy', async () => {
    await api.me()
    await saveActiveSetlistsOffline()
    const err = await api.getSetlist('missing').catch((e) => e)
    expect(err).not.toBeInstanceOf(OfflineError)
    expect(err.message).toBe('Not found')
    expect(err.status).toBe(404)
  })

  it('ignores another user\'s saved copy', async () => {
    await api.me()
    await saveActiveSetlistsOffline()
    server.mockImplementationOnce(async () => json({ user: { ...user, id: 'u2' } }))
    await api.me()
    down = true
    await expect(api.getSetlist('s1')).rejects.toBeInstanceOf(OfflineError)
  })
})

describe('api tempo saves', () => {
  it('reads a tune only after a tempo save for it has finished', async () => {
    const order = []
    let finishSave
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url, init) => {
        order.push(`${init.method} ${url}`)
        if (init.method === 'PUT') await new Promise((r) => (finishSave = r))
        return json({ arrangement: { id: 'a1', tempo: 125, documents: [] } })
      }),
    )
    // The form reads first: its page is made before the tune page (which saves its last nudge) goes away.
    const reading = api.getArrangement('a1')
    const saving = api.setTempo('a1', 125)
    await new Promise((r) => setTimeout(r, 10))
    expect(order).toEqual(['PUT /api/arrangements/a1/tempo'])
    finishSave()
    await saving
    expect((await reading).tempo).toBe(125)
    expect(order).toEqual(['PUT /api/arrangements/a1/tempo', 'GET /api/arrangements/a1'])
  })
})
