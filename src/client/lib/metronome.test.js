import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  createMetronome,
  isAccent,
  isStartStopKey,
  pausedWhileHidden,
  planBeats,
  spaceToggles,
  SPACE_REPEAT_MS,
  tapTempo,
} from './metronome.js'
import { createAudio } from './audio.js'

describe('planBeats', () => {
  it('schedules every beat before the horizon at the tempo spacing', () => {
    const plan = planBeats({ nextTime: 0, beat: 0, until: 1.6, bpm: 120, beatsPerBar: 3 })
    expect(plan.events).toEqual([
      { beat: 0, time: 0 },
      { beat: 1, time: 0.5 },
      { beat: 2, time: 1 },
      { beat: 0, time: 1.5 },
    ])
    expect(plan.nextTime).toBe(2)
    expect(plan.beat).toBe(1)
  })

  it('schedules nothing when the next beat is past the horizon', () => {
    const plan = planBeats({ nextTime: 5, beat: 2, until: 4, bpm: 200, beatsPerBar: 4 })
    expect(plan).toEqual({ events: [], nextTime: 5, beat: 2 })
  })

  it('wraps the beat when the bar shortens mid-play', () => {
    const plan = planBeats({ nextTime: 0, beat: 3, until: 0.1, bpm: 60, beatsPerBar: 3 })
    expect(plan.events[0].beat).toBe(0)
  })
})

describe('isAccent', () => {
  it('accents beat one by default', () => {
    expect([0, 1, 2, 3].map((b) => isAccent(b, 4, 'one'))).toEqual([true, false, false, false])
  })

  it('accents 2 and 4 in even meters', () => {
    expect([0, 1, 2, 3].map((b) => isAccent(b, 4, 'two_four'))).toEqual([false, true, false, true])
  })

  it('falls back to beat one for 2 and 4 in odd meters', () => {
    expect([0, 1, 2].map((b) => isAccent(b, 3, 'two_four'))).toEqual([true, false, false])
  })
})

describe('tapTempo', () => {
  it('averages tap intervals', () => {
    let state = { taps: [] }
    for (const t of [0, 500, 1000, 1500]) state = tapTempo(state.taps, t)
    expect(state.bpm).toBe(120)
  })

  it('starts over after a pause', () => {
    const { taps, bpm } = tapTempo([0, 500], 5000)
    expect(taps).toEqual([5000])
    expect(bpm).toBeNull()
  })
})

describe('createMetronome sound', () => {
  afterEach(() => vi.unstubAllGlobals())

  /** A fake AudioContext whose clock the test moves, counting the oscillators it makes. */
  function fakeContext() {
    const node = () => ({
      connect: (next) => next,
      frequency: {},
      gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} },
      start() {},
      stop() {},
    })
    const ctx = {
      currentTime: 0,
      destination: {},
      sampleRate: 48000,
      state: 'suspended',
      oscillators: 0,
      unlocks: 0,
      resume: async () => {},
      close() {},
      createGain: node,
      createBuffer: () => ({}),
    }
    ctx.createOscillator = () => (ctx.oscillators++, node())
    ctx.createBufferSource = () => (ctx.unlocks++, node())
    return ctx
  }

  function setup(settings) {
    vi.stubGlobal('requestAnimationFrame', () => 1)
    vi.stubGlobal('cancelAnimationFrame', () => {})
    const ctx = fakeContext()
    const beats = []
    const metronome = createMetronome({
      getSettings: () => ({ bpm: 120, beatsPerBar: 4, accent: 'one', ...settings }),
      onBeat: (b) => beats.push(b),
      audio: createAudio(() => ctx),
      holdReload: () => () => {},
    })
    return { ctx, beats, metronome }
  }

  async function play(sound) {
    let frame
    const { ctx, beats, metronome } = setup({ sound })
    vi.stubGlobal('requestAnimationFrame', (fn) => ((frame = fn), 1))
    await metronome.start()
    ctx.currentTime = 0.06 // past the first click
    frame()
    metronome.destroy()
    return { oscillators: ctx.oscillators, beats }
  }

  it('clicks when sound is on', async () => {
    const { oscillators, beats } = await play(true)
    expect(oscillators).toBeGreaterThan(0)
    expect(beats).toEqual([0, -1])
  })

  it('makes no audio nodes when sound is off, but still lights the beats', async () => {
    const { oscillators, beats } = await play(false)
    expect(oscillators).toBe(0)
    expect(beats).toEqual([0, -1])
  })

  it('opens the audio output inside the tap that starts it, even when muted', async () => {
    const { ctx, metronome } = setup({ sound: false })
    const started = metronome.start()
    expect(ctx.unlocks).toBe(1) // before the first await
    await started
    metronome.destroy()
  })

  it('reopens the audio output when unmuted while playing, and clicks again', async () => {
    const settings = { sound: false }
    const { ctx, metronome } = setup(settings)
    await metronome.start()
    expect(ctx.oscillators).toBe(0)
    settings.sound = true
    metronome.unlock()
    expect(ctx.unlocks).toBe(2)
    ctx.currentTime = 1
    await new Promise((r) => setTimeout(r, 40)) // one scheduler tick
    expect(ctx.oscillators).toBeGreaterThan(0)
    metronome.destroy()
  })

  it('keeps the shared context open for the next tune', async () => {
    const { ctx, metronome } = setup({ sound: true })
    ctx.close = vi.fn()
    await metronome.start()
    metronome.destroy()
    expect(ctx.close).not.toHaveBeenCalled()
  })

  it('moves to the new context when unmuting replaces a broken one, still clicking', async () => {
    vi.stubGlobal('requestAnimationFrame', () => 1)
    vi.stubGlobal('cancelAnimationFrame', () => {})
    const contexts = [fakeContext(), fakeContext()]
    let unlocks = 0
    const metronome = createMetronome({
      getSettings: () => ({ bpm: 120, beatsPerBar: 4, accent: 'one', sound: true }),
      onBeat() {},
      audio: { unlock: () => contexts[Math.min(unlocks++, 1)] },
      holdReload: () => () => {},
    })
    await metronome.start()
    metronome.unlock()
    contexts[1].currentTime = 0.01
    await new Promise((r) => setTimeout(r, 40))
    expect(contexts[1].oscillators).toBeGreaterThan(0)
    metronome.destroy()
  })
})

describe('pausedWhileHidden', () => {
  it('is true when the audio clock stood still in the background', () => {
    expect(pausedWhileHidden({ audioElapsed: 0, wallElapsed: 30 })).toBe(true)
  })

  it('is false when the audio kept playing, or the app was hidden only a moment', () => {
    expect(pausedWhileHidden({ audioElapsed: 29.9, wallElapsed: 30 })).toBe(false)
    expect(pausedWhileHidden({ audioElapsed: 0, wallElapsed: 0.5 })).toBe(false)
  })
})

describe('createMetronome stopped by the OS', () => {
  afterEach(() => vi.unstubAllGlobals())

  /** A context that reports state changes, and a document whose visibility the test sets. */
  function setup() {
    vi.stubGlobal('requestAnimationFrame', () => 1)
    vi.stubGlobal('cancelAnimationFrame', () => {})
    const ctx = Object.assign(new EventTarget(), {
      currentTime: 0,
      state: 'running',
      destination: {},
      sampleRate: 48000,
      resume: async () => {},
      createBuffer: () => ({}),
      createBufferSource: () => ({ connect() {}, start() {} }),
      createOscillator: () => ({ frequency: {}, connect: (n) => n, start() {}, stop() {} }),
      createGain: () => ({ gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect: (n) => n }),
    })
    const doc = Object.assign(new EventTarget(), { visibilityState: 'visible' })
    const clock = { now: 0 }
    const beats = []
    const onStop = vi.fn()
    const metronome = createMetronome({
      getSettings: () => ({ bpm: 120, beatsPerBar: 4, accent: 'one', sound: true }),
      onBeat: (b) => beats.push(b),
      onStop,
      doc,
      now: () => clock.now,
      audio: { unlock: () => ctx },
      holdReload: () => () => {},
    })
    const setVisibility = (state) => {
      doc.visibilityState = state
      doc.dispatchEvent(new Event('visibilitychange'))
    }
    return { ctx, clock, beats, onStop, metronome, setVisibility }
  }

  it('stops when the audio is interrupted, and says so', async () => {
    const { ctx, beats, onStop, metronome } = setup()
    await metronome.start()
    ctx.state = 'interrupted'
    ctx.dispatchEvent(new Event('statechange'))
    expect(onStop).toHaveBeenCalledOnce()
    expect(beats.at(-1)).toBe(-1)
    // Not playing any more: the next press starts it again.
    ctx.state = 'running'
    await metronome.start()
    expect(onStop).toHaveBeenCalledOnce()
    metronome.destroy()
  })

  it('stops on returning to the app when the audio clock stood still meanwhile', async () => {
    const { clock, onStop, metronome, setVisibility } = setup()
    await metronome.start()
    setVisibility('hidden')
    clock.now = 20_000
    setVisibility('visible')
    expect(onStop).toHaveBeenCalledOnce()
    metronome.destroy()
  })

  it('keeps playing when the audio carried on in the background', async () => {
    const { ctx, clock, onStop, metronome, setVisibility } = setup()
    await metronome.start()
    setVisibility('hidden')
    clock.now = 20_000
    ctx.currentTime = 20
    setVisibility('visible')
    expect(onStop).not.toHaveBeenCalled()
    metronome.destroy()
  })

  it('does not report its own stop', async () => {
    const { ctx, onStop, metronome } = setup()
    await metronome.start()
    metronome.stop()
    ctx.state = 'suspended'
    ctx.dispatchEvent(new Event('statechange'))
    expect(onStop).not.toHaveBeenCalled()
    metronome.destroy()
  })
})

describe('isStartStopKey', () => {
  // A stand-in for the focused element: `closest` answers whether one of these selectors matches it.
  const at = (matches = [], { isContentEditable = false } = {}) => ({
    closest: (selectors) => (selectors.split(',').some((s) => matches.includes(s.trim())) ? {} : null),
    isContentEditable,
  })
  const space = (target) => ({ code: 'Space', key: ' ', target })

  it('takes Space anywhere, a focused button included', () => {
    expect(isStartStopKey(space(at()))).toBe(true)
    expect(isStartStopKey(space(at(['button'])))).toBe(true)
    expect(isStartStopKey(space(undefined))).toBe(true)
    expect(isStartStopKey({ code: '', key: ' ', target: at() })).toBe(true)
  })

  it('leaves Space alone in text fields and pop-up menus', () => {
    for (const where of ['input', 'textarea', 'select', 'dialog', '[role="menu"]']) {
      expect(isStartStopKey(space(at([where]))), where).toBe(false)
    }
    expect(isStartStopKey(space(at([], { isContentEditable: true })))).toBe(false)
  })

  it('ignores other keys', () => {
    expect(isStartStopKey({ code: 'Enter', key: 'Enter', target: at() })).toBe(false)
  })
})

describe('spaceToggles', () => {
  it('toggles on the first press, and on a press after the repeat window', () => {
    expect(spaceToggles({ timeStamp: 1000, repeat: false }, undefined)).toBe(true)
    expect(spaceToggles({ timeStamp: 1000 + SPACE_REPEAT_MS, repeat: false }, 1000)).toBe(true)
  })

  it('ignores key repeats', () => {
    expect(spaceToggles({ timeStamp: 5000, repeat: true }, 1000)).toBe(false)
    expect(spaceToggles({ timeStamp: 5000, repeat: true }, undefined)).toBe(false)
  })

  it("toggles once for a held pedal's separate presses every 250 ms", () => {
    let last
    const toggles = [0, 250, 500, 750, 1000].map((timeStamp) => {
      const t = spaceToggles({ timeStamp, repeat: false }, last)
      last = timeStamp
      return t
    })
    expect(toggles).toEqual([true, false, false, false, false])
  })
})
