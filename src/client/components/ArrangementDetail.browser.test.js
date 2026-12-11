import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render } from 'vitest-browser-svelte'
import { userEvent } from 'vitest/browser'
import ArrangementDetail from './ArrangementDetail.svelte'
import { api } from '../lib/api.js'
import { connection } from '../lib/connection.svelte.js'
import { AUTUMN_LEAVES, SO_WHAT, document } from '../test/fixtures.js'

vi.mock('../lib/api.js', () => ({ api: { setTempo: vi.fn() } }))

const SHEET = document(SO_WHAT.id, 'so what.png')
const CHART = document(SO_WHAT.id, 'chart.pdf', { type: 'arrangement', contentType: 'application/pdf', size: 3.4 * 1024 * 1024 })
const fileUrl = (doc) => `/api/arrangements/${SO_WHAT.id}/documents/${doc.id}/file`

describe('ArrangementDetail documents', () => {
  it('shows an image document on the page and links other files, each with its type', async () => {
    const screen = await render(ArrangementDetail, { arrangement: { ...SO_WHAT, documents: [SHEET, CHART] } })

    await expect.element(screen.getByRole('heading', { name: 'Documents' })).toBeVisible()
    const image = screen.getByRole('img', { name: 'Lead sheet: so what.png' })
    await expect.element(image).toHaveAttribute('src', fileUrl(SHEET))
    await expect.element(screen.getByRole('link', { name: 'Lead sheet: so what.png' })).toHaveAttribute('href', fileUrl(SHEET))

    const file = screen.getByRole('link', { name: /chart\.pdf\s+Arrangement\s+·\s+3\.4 MB/ })
    await expect.element(file).toHaveAttribute('href', fileUrl(CHART))
  })

  it('opens an image in the app with a way to close it, instead of leaving for the file', async () => {
    const screen = await render(ArrangementDetail, { arrangement: { ...SO_WHAT, documents: [SHEET] } })
    const hash = location.hash

    await screen.getByRole('link', { name: 'Lead sheet: so what.png' }).click()
    const viewer = screen.getByRole('dialog', { name: 'Lead sheet · so what.png' })
    await expect.element(viewer).toBeVisible()
    await expect.element(viewer.getByRole('img', { name: 'Lead sheet: so what.png' })).toHaveAttribute('src', fileUrl(SHEET))
    expect(location.hash).toBe(hash)

    await viewer.getByRole('button', { name: 'Close' }).click()
    await expect.element(viewer).not.toBeInTheDocument()
  })

  it('closes the image viewer with Escape', async () => {
    const screen = await render(ArrangementDetail, { arrangement: { ...SO_WHAT, documents: [SHEET] } })
    await screen.getByRole('link', { name: 'Lead sheet: so what.png' }).click()
    const viewer = screen.getByRole('dialog')
    await expect.element(viewer).toBeVisible()
    await userEvent.keyboard('{Escape}')
    await expect.element(viewer).not.toBeInTheDocument()
  })

  it('has no Documents section for a tune without any, or one saved before documents existed', async () => {
    const { documents: _documents, ...older } = SO_WHAT
    for (const arrangement of [SO_WHAT, older]) {
      const screen = await render(ArrangementDetail, { arrangement })
      await expect.element(screen.getByRole('heading', { name: 'So What' })).toBeVisible()
      await expect.element(screen.getByRole('heading', { name: 'Documents' })).not.toBeInTheDocument()
      screen.unmount()
    }
  })

  it('says offline that a document may not show', async () => {
    connection.offline = true
    const screen = await render(ArrangementDetail, { arrangement: { ...SO_WHAT, documents: [SHEET] } })
    await expect.element(screen.getByText(/You're offline/)).toBeVisible()
  })
})

describe('ArrangementDetail tune details', () => {
  beforeEach(() => {
    vi.mocked(api.setTempo).mockReset().mockImplementation(async (id, tempo) => ({ ...SO_WHAT, id, tempo }))
  })

  it("saves a tempo nudged on the metronome as the tune's tempo, and tells the page", async () => {
    const ontempo = vi.fn()
    const screen = await render(ArrangementDetail, { arrangement: { ...SO_WHAT, tempo: 120 }, ontempo })
    await screen.getByRole('button', { name: 'Faster' }).click()
    await expect.poll(() => api.setTempo.mock.calls, { timeout: 3000 }).toEqual([[SO_WHAT.id, 121]])
    await expect.poll(() => ontempo.mock.calls).toEqual([[expect.objectContaining({ id: SO_WHAT.id, tempo: 121 })]])
  })

  it('saves a nudge to the tune it was made on when the next tune opens straight away', async () => {
    const ontempo = vi.fn()
    const screen = await render(ArrangementDetail, { arrangement: { ...SO_WHAT, tempo: 120 }, ontempo })
    await screen.getByRole('button', { name: 'Faster' }).click()
    await screen.rerender({ arrangement: AUTUMN_LEAVES, ontempo })

    await expect.element(screen.getByRole('heading', { name: 'Autumn Leaves' })).toBeVisible()
    expect(api.setTempo.mock.calls).toEqual([[SO_WHAT.id, 121]])
    await expect.poll(() => ontempo.mock.calls).toEqual([[expect.objectContaining({ id: SO_WHAT.id, tempo: 121 })]])
    await expect.element(screen.getByText(String(AUTUMN_LEAVES.tempo), { exact: true })).toBeVisible()
  })

  it('shows the drum solo intro and its note', async () => {
    const screen = await render(ArrangementDetail, { arrangement: { ...SO_WHAT, drumsEntry: 'solo_intro', drumsEntryNote: '8 bars' } })
    await expect.element(screen.getByText('Drum solo intro', { exact: true })).toBeVisible()
    await expect.element(screen.getByText(/Drum solo intro: 8 bars/)).toBeVisible()
  })
})
