import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render } from 'vitest-browser-svelte'
import ArrangementEditPage from './ArrangementEditPage.svelte'
import { api } from '../lib/api.js'
import { SO_WHAT } from '../test/fixtures.js'

vi.mock('../lib/api.js', () => ({
  api: { getArrangement: vi.fn(), updateArrangement: vi.fn(), createArrangement: vi.fn(), deleteArrangement: vi.fn() },
}))

const FROM = { setlistId: 's1', index: 1 }

beforeEach(() => {
  vi.mocked(api.getArrangement).mockReset().mockResolvedValue(SO_WHAT)
  vi.mocked(api.updateArrangement).mockReset().mockImplementation(async (id, data) => ({ ...SO_WHAT, ...data, id }))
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
