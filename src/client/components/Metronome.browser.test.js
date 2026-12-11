import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render } from 'vitest-browser-svelte'
import { page, userEvent } from 'vitest/browser'
import Metronome from './Metronome.svelte'
import { session } from '../lib/session.svelte.js'
import { audio } from '../lib/audio.js'
import { SPACE_REPEAT_MS } from '../lib/metronome.js'
import { resolvePreferences } from '../../shared/preferences.js'

// A fake shared AudioContext (lib/audio.js) whose clock runs in real time.
const counts = vi.hoisted(() => ({ oscillators: 0, silentBuffers: 0 }))
vi.mock('../lib/audio.js', async (importOriginal) => {
  const { createAudio } = await importOriginal()
  const node = () => ({
    frequency: {},
    gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} },
    connect: (next) => next,
    start() {},
    stop() {},
  })
  const started = performance.now()
  // An EventTarget, so the metronome can follow its state changes.
  const ctx = Object.assign(new EventTarget(), {
    state: 'suspended',
    sampleRate: 48000,
    destination: {},
    resume: async () => {
      ctx.state = 'running'
    },
    createGain: node,
    createOscillator: () => (counts.oscillators++, node()),
    createBufferSource: () => (counts.silentBuffers++, node()),
    createBuffer: () => ({}),
  })
  Object.defineProperty(ctx, 'currentTime', { get: () => (performance.now() - started) / 1000 })
  return { createAudio, audio: createAudio(() => ctx) }
})

describe('Metronome sound', () => {
  beforeEach(() => {
    counts.oscillators = 0
    counts.silentBuffers = 0
    session.preferences = resolvePreferences({ sound: false })
    session.soundOverride = null
  })

  it('starts clicking when unmuted while playing (sound off in Preferences)', async () => {
    render(Metronome, { tempo: 240 })
    await page.getByRole('button', { name: 'Start metronome' }).click()
    await expect.element(page.getByRole('button', { name: 'Stop metronome' })).toBeVisible()
    expect(counts.silentBuffers).toBe(1)
    expect(counts.oscillators).toBe(0)

    await page.getByRole('button', { name: 'Mute metronome' }).click()
    await expect.element(page.getByRole('button', { name: 'Mute metronome' })).toHaveAttribute('aria-pressed', 'false')
    expect(counts.silentBuffers).toBe(2) // the unmute tap reopened the audio output
    await expect.poll(() => counts.oscillators).toBeGreaterThan(0)
    await page.getByRole('button', { name: 'Stop metronome' }).click()
  })
})

describe('Metronome tune settings', () => {
  beforeEach(() => {
    session.preferences = resolvePreferences({ sound: false })
    session.soundOverride = null
  })

  it('shows the count-in, and has no accent buttons (the tune sets its accent)', async () => {
    const screen = await render(Metronome, { tempo: 120, countIn: '1-2-1-2-3' })
    await expect.element(screen.getByText(/Count in/)).toHaveTextContent('Count in 1-2-1-2-3')
    await expect.element(screen.getByRole('button', { name: 'Mute metronome' })).toBeVisible()
    await expect.element(screen.getByRole('group', { name: 'Accent' })).not.toBeInTheDocument()
  })

  it("lights the tune's accent: 2 and 4", async () => {
    const screen = await render(Metronome, { tempo: 120, accent: 'two_four' })
    const accented = [...screen.container.querySelectorAll('.beat')].map((b) => b.classList.contains('accent'))
    expect(accented).toEqual([false, true, false, true])
  })

  it('reports nudges once they settle, as one tempo change', async () => {
    const onTempoChange = vi.fn()
    const screen = await render(Metronome, { tempo: 120, onTempoChange })
    for (let i = 0; i < 3; i++) await screen.getByRole('button', { name: 'Faster' }).click()
    await expect.element(screen.getByText('123')).toBeVisible()
    expect(onTempoChange).not.toHaveBeenCalled()
    await expect.poll(() => onTempoChange.mock.calls, { timeout: 3000 }).toEqual([[123]])
  })

  it('reports a pending nudge right away when the tune is left', async () => {
    const onTempoChange = vi.fn()
    const screen = await render(Metronome, { tempo: 120, onTempoChange })
    await screen.getByRole('button', { name: 'Slower' }).click()
    screen.unmount()
    expect(onTempoChange).toHaveBeenCalledWith(119)
  })

  it("follows the tune's tempo when it changes, but not over a nudge waiting to be saved", async () => {
    const onTempoChange = vi.fn()
    const screen = await render(Metronome, { tempo: 120, onTempoChange })
    await screen.rerender({ tempo: 132 })
    await expect.element(screen.getByText('132', { exact: true })).toBeVisible()

    await screen.getByRole('button', { name: 'Faster' }).click()
    await screen.rerender({ tempo: 100 })
    await expect.element(screen.getByText('133', { exact: true })).toBeVisible()
    await expect.poll(() => onTempoChange.mock.calls, { timeout: 3000 }).toEqual([[133]])
  })

  it('shows as stopped when the OS interrupts the audio, so one tap starts it again', async () => {
    const screen = await render(Metronome, { tempo: 120 })
    await screen.getByRole('button', { name: 'Start metronome' }).click()
    await expect.element(screen.getByRole('button', { name: 'Stop metronome' })).toBeVisible()

    const ctx = audio.context()
    ctx.state = 'interrupted'
    ctx.dispatchEvent(new Event('statechange'))
    await expect.element(screen.getByRole('button', { name: 'Start metronome' })).toBeVisible()

    await screen.getByRole('button', { name: 'Start metronome' }).click()
    await expect.element(screen.getByRole('button', { name: 'Stop metronome' })).toBeVisible()
    await screen.getByRole('button', { name: 'Stop metronome' }).click()
  })
})

describe('Metronome Space key (a page-turn pedal sends Space)', () => {
  const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  // A Space press the way a held key or pedal resends it, on whatever has focus.
  const resend = (repeat) =>
    (document.activeElement ?? document.body).dispatchEvent(
      new KeyboardEvent('keydown', { code: 'Space', key: ' ', repeat, bubbles: true, cancelable: true }),
    )

  beforeEach(() => {
    session.preferences = resolvePreferences({ sound: false })
    session.soundOverride = null
  })

  it('starts and stops with a button focused, without pressing that button', async () => {
    const onTempoChange = vi.fn()
    const screen = await render(Metronome, { tempo: 120, onTempoChange })
    const mute = screen.getByRole('button', { name: 'Mute metronome' })
    const muted = mute.element().getAttribute('aria-pressed')

    screen.getByRole('button', { name: 'Faster' }).element().focus()
    await userEvent.keyboard(' ')
    await expect.element(screen.getByRole('button', { name: 'Stop metronome' })).toBeVisible()
    await expect.element(screen.getByText('120', { exact: true })).toBeVisible()

    mute.element().focus()
    await pause(SPACE_REPEAT_MS)
    await userEvent.keyboard(' ')
    await expect.element(screen.getByRole('button', { name: 'Start metronome' })).toBeVisible()
    await expect.element(mute).toHaveAttribute('aria-pressed', muted)
    await pause(1000) // past the nudge save delay: nothing was nudged
    expect(onTempoChange).not.toHaveBeenCalled()
  })

  it('leaves Space alone while typing in a field', async () => {
    const screen = await render(Metronome, { tempo: 120 })
    const field = document.createElement('input')
    document.body.append(field)
    try {
      field.focus()
      await userEvent.keyboard(' ')
      expect(field.value).toBe(' ')
      await pause(50)
      await expect.element(screen.getByRole('button', { name: 'Start metronome' })).toBeVisible()
    } finally {
      field.remove()
    }
  })

  it('toggles once while a key or pedal is held', async () => {
    const screen = await render(Metronome, { tempo: 120 })
    await userEvent.keyboard(' ')
    await expect.element(screen.getByRole('button', { name: 'Stop metronome' })).toBeVisible()

    resend(true) // key repeat
    resend(false) // a pedal's next press, 250 ms or less later
    await pause(50)
    await expect.element(screen.getByRole('button', { name: 'Stop metronome' })).toBeVisible()

    await pause(SPACE_REPEAT_MS)
    await userEvent.keyboard(' ')
    await expect.element(screen.getByRole('button', { name: 'Start metronome' })).toBeVisible()
  })
})
