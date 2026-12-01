import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render } from 'vitest-browser-svelte'
import { page } from 'vitest/browser'
import Metronome from './Metronome.svelte'
import { session } from '../lib/session.svelte.js'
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
  const ctx = {
    state: 'suspended',
    sampleRate: 48000,
    destination: {},
    get currentTime() {
      return (performance.now() - started) / 1000
    },
    resume: async () => {
      ctx.state = 'running'
    },
    createGain: node,
    createOscillator: () => (counts.oscillators++, node()),
    createBufferSource: () => (counts.silentBuffers++, node()),
    createBuffer: () => ({}),
  }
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
