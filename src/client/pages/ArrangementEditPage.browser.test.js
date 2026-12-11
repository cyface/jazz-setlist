import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render } from 'vitest-browser-svelte'
import ArrangementEditPage from './ArrangementEditPage.svelte'
import { api } from '../lib/api.js'
import { BLUE_BOSSA, breakItem, setlist, SO_WHAT, tuneItem } from '../test/fixtures.js'

vi.mock('../lib/api.js', () => ({
  OfflineError: class OfflineError extends Error {},
  api: {
    getArrangement: vi.fn(),
    updateArrangement: vi.fn(),
    createArrangement: vi.fn(),
    deleteArrangement: vi.fn(),
    addTuneToSetlist: vi.fn(),
    getSetlist: vi.fn(),
  },
}))

const FROM = { setlistId: 's1', index: 1 }

beforeEach(() => {
  vi.mocked(api.getArrangement).mockReset().mockResolvedValue(SO_WHAT)
  vi.mocked(api.updateArrangement).mockReset().mockImplementation(async (id, data) => ({ ...SO_WHAT, ...data, id }))
  vi.mocked(api.createArrangement).mockReset().mockImplementation(async (data) => ({ ...SO_WHAT, ...data, id: 'new-1' }))
  vi.mocked(api.addTuneToSetlist).mockReset()
  vi.mocked(api.getSetlist).mockReset()
  history.replaceState(null, '', `#/arrangements/${SO_WHAT.id}/edit`)
})

describe('ArrangementEditPage leaving the form', () => {
  it('Cancel goes back to the tune open in the setlist it came from, without leaving the form in history', async () => {
    const before = history.length
    const screen = await render(ArrangementEditPage, { id: SO_WHAT.id, from: FROM })
    await screen.getByRole('link', { name: 'Cancel' }).click()

    expect(location.hash).toBe(`#/setlists/s1?tune=1&arrangement=${SO_WHAT.id}`)
    expect(history.length).toBe(before)
  })

  it('Save goes back to the tune open in the setlist, after saving', async () => {
    const before = history.length
    const screen = await render(ArrangementEditPage, { id: SO_WHAT.id, from: FROM })
    await screen.getByRole('spinbutton', { name: /Tempo \(bpm\)/ }).fill('140')
    await screen.getByRole('button', { name: 'Save' }).click()

    await expect.poll(() => location.hash).toBe(`#/setlists/s1?tune=1&arrangement=${SO_WHAT.id}`)
    expect(api.updateArrangement).toHaveBeenCalledWith(SO_WHAT.id, expect.objectContaining({ tempo: 140 }))
    expect(history.length).toBe(before)
  })

  it('without a setlist, Save and Cancel go to the tune', async () => {
    const before = history.length
    const screen = await render(ArrangementEditPage, { id: SO_WHAT.id })
    await expect.element(screen.getByRole('link', { name: 'Cancel' })).toHaveAttribute('href', `#/arrangements/${SO_WHAT.id}`)
    await screen.getByRole('button', { name: 'Save' }).click()
    await expect.poll(() => location.hash).toBe(`#/arrangements/${SO_WHAT.id}`)
    expect(history.length).toBe(before)
  })

  it('stays on the form and shows the error when saving fails', async () => {
    vi.mocked(api.updateArrangement).mockRejectedValue(new Error('tempo: Too big'))
    const screen = await render(ArrangementEditPage, { id: SO_WHAT.id, from: FROM })
    await screen.getByRole('button', { name: 'Save' }).click()

    await expect.element(screen.getByText('tempo: Too big')).toBeVisible()
    expect(location.hash).toBe(`#/arrangements/${SO_WHAT.id}/edit`)
  })
})

describe('ArrangementEditPage fields', () => {
  it('saves the count-in, the metronome accent and a drum solo intro', async () => {
    const screen = await render(ArrangementEditPage, { id: SO_WHAT.id })
    // The radio buttons are styled labels: click their text.
    await screen.getByText('1-2-1-2-3', { exact: true }).click()
    await screen.getByText('2 & 4', { exact: true }).click()
    await screen.getByText('Solo intro', { exact: true }).click()
    await screen.getByRole('textbox', { name: 'Solo intro' }).fill('8 bars')
    await screen.getByRole('button', { name: 'Save' }).click()

    await expect.poll(() => api.updateArrangement.mock.calls.length).toBe(1)
    expect(api.updateArrangement).toHaveBeenCalledWith(
      SO_WHAT.id,
      expect.objectContaining({ countIn: '1-2-1-2-3', accent: 'two_four', drumsEntry: 'solo_intro', drumsEntryNote: '8 bars' }),
    )
  })

  it('offers the 1-2-3-4-1 count-in and saves it', async () => {
    const screen = await render(ArrangementEditPage, { id: SO_WHAT.id })
    await screen.getByText('1-2-3-4-1', { exact: true }).click()
    await screen.getByRole('button', { name: 'Save' }).click()

    await expect.poll(() => api.updateArrangement.mock.calls.length).toBe(1)
    expect(api.updateArrangement).toHaveBeenCalledWith(SO_WHAT.id, expect.objectContaining({ countIn: '1-2-3-4-1' }))
  })

  it("doesn't keep the 'come in at' cue as the solo intro", async () => {
    vi.mocked(api.getArrangement).mockResolvedValue({ ...SO_WHAT, drumsEntry: 'later', drumsEntryNote: 'bridge' })
    const screen = await render(ArrangementEditPage, { id: SO_WHAT.id })
    await expect.element(screen.getByRole('textbox', { name: 'Drums come in at' })).toHaveValue('bridge')
    await screen.getByText('Solo intro', { exact: true }).click()
    await expect.element(screen.getByRole('textbox', { name: 'Solo intro' })).toHaveValue('')
  })

  it('offers 2 & 4 only with an even number of beats per bar', async () => {
    const screen = await render(ArrangementEditPage, { id: SO_WHAT.id })
    await expect.element(screen.getByRole('radio', { name: '2 & 4' })).toBeVisible()
    await screen.getByRole('combobox', { name: 'Beats per bar' }).selectOptions('3')
    await expect.element(screen.getByRole('radio', { name: '2 & 4' })).not.toBeInTheDocument()
  })
})

describe('ArrangementEditPage: a new tune from a setlist search', () => {
  // The setlist after the add: set 1 has two tunes, a break, then the new tune (index 2 among the tunes).
  const BEFORE_ADD = setlist([tuneItem(SO_WHAT), tuneItem(BLUE_BOSSA), breakItem()])
  const AFTER_ADD = setlist([...BEFORE_ADD.items, tuneItem({ ...SO_WHAT, id: 'new-1', title: 'Giant Steps' })])

  beforeEach(() => {
    history.replaceState(null, '', '#/arrangements/new?setlist=s1&title=Giant%20Steps')
  })

  it('prefills the title; Save creates the tune, adds it to the setlist and opens it there', async () => {
    vi.mocked(api.addTuneToSetlist).mockResolvedValue(AFTER_ADD)
    const before = history.length
    const screen = await render(ArrangementEditPage, { id: null, addTo: 's1', title: 'Giant Steps' })

    await expect.element(screen.getByRole('textbox', { name: 'Title' })).toHaveValue('Giant Steps')
    await screen.getByRole('button', { name: 'Save' }).click()

    await expect.poll(() => location.hash).toBe('#/setlists/s1?tune=2&arrangement=new-1')
    expect(api.createArrangement).toHaveBeenCalledWith(expect.objectContaining({ title: 'Giant Steps' }))
    expect(api.addTuneToSetlist).toHaveBeenCalledWith('s1', 'new-1')
    expect(history.length).toBe(before)
  })

  it('Cancel goes back to the setlist', async () => {
    const screen = await render(ArrangementEditPage, { id: null, addTo: 's1', title: 'Giant Steps' })
    await screen.getByRole('link', { name: 'Cancel' }).click()
    expect(location.hash).toBe('#/setlists/s1')
    expect(api.createArrangement).not.toHaveBeenCalled()
  })

  it('when adding to the setlist fails, saving again retries the add without a second tune', async () => {
    vi.mocked(api.addTuneToSetlist).mockRejectedValueOnce(new Error('Network down')).mockResolvedValue(AFTER_ADD)
    vi.mocked(api.getSetlist).mockResolvedValue(BEFORE_ADD)
    const screen = await render(ArrangementEditPage, { id: null, addTo: 's1', title: 'Giant Steps' })
    await screen.getByRole('button', { name: 'Save' }).click()
    await expect.element(screen.getByText(/“Giant Steps” is saved, but wasn't added to the setlist: Network down/)).toBeVisible()

    await screen.getByRole('button', { name: 'Save' }).click()
    await expect.poll(() => location.hash).toBe('#/setlists/s1?tune=2&arrangement=new-1')
    expect(api.createArrangement).toHaveBeenCalledTimes(1)
    expect(api.updateArrangement).toHaveBeenCalledWith('new-1', expect.objectContaining({ title: 'Giant Steps' }))
  })

  it("doesn't add it twice when the add landed but its answer was lost", async () => {
    vi.mocked(api.addTuneToSetlist).mockRejectedValue(new Error('Network down'))
    vi.mocked(api.getSetlist).mockResolvedValue(AFTER_ADD)
    const screen = await render(ArrangementEditPage, { id: null, addTo: 's1', title: 'Giant Steps' })
    await screen.getByRole('button', { name: 'Save' }).click()
    await expect.element(screen.getByText(/wasn't added to the setlist/)).toBeVisible()

    await screen.getByRole('button', { name: 'Save' }).click()
    await expect.poll(() => location.hash).toBe('#/setlists/s1?tune=2&arrangement=new-1')
    expect(api.addTuneToSetlist).toHaveBeenCalledTimes(1)
  })

  it('when the add keeps failing, Cancel goes to the saved tune', async () => {
    vi.mocked(api.addTuneToSetlist).mockRejectedValue(new Error('A setlist holds at most 200 items'))
    const screen = await render(ArrangementEditPage, { id: null, addTo: 's1', title: 'Giant Steps' })
    await screen.getByRole('button', { name: 'Save' }).click()
    await expect.element(screen.getByText(/wasn't added to the setlist: A setlist holds at most 200 items/)).toBeVisible()

    await screen.getByRole('link', { name: 'Cancel' }).click()
    expect(location.hash).toBe('#/arrangements/new-1')
  })

  it("doesn't retry the add when the setlist can only come from the saved copy, and doesn't double a period", async () => {
    const offline = new Error('Could not reach the server. If your session expired, reload the page.')
    vi.mocked(api.addTuneToSetlist).mockRejectedValue(offline)
    vi.mocked(api.getSetlist).mockResolvedValue({ ...BEFORE_ADD, savedAt: '2026-12-09T10:00:00Z' })
    const screen = await render(ArrangementEditPage, { id: null, addTo: 's1', title: 'Giant Steps' })
    await screen.getByRole('button', { name: 'Save' }).click()
    await expect
      .element(screen.getByText(/added to the setlist: Could not reach the server\. If your session expired, reload the page\. Save tries again/))
      .toBeVisible()

    await screen.getByRole('button', { name: 'Save' }).click()
    await expect.element(screen.getByText(/added to the setlist: Could not reach the server to check the setlist\. Save/)).toBeVisible()
    expect(api.addTuneToSetlist).toHaveBeenCalledTimes(1)
    expect(location.hash).toBe('#/arrangements/new?setlist=s1&title=Giant%20Steps')
  })
})
