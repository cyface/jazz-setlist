import { describe, expect, it, vi } from 'vitest'
import { createAudio, STUCK_MS } from './audio.js'

function fakeContext(state = 'suspended') {
  const ctx = {
    state,
    sampleRate: 48000,
    destination: {},
    resume: vi.fn(async () => {
      ctx.state = 'running'
    }),
    createBuffer: vi.fn(() => ({})),
    close: vi.fn(async () => {
      ctx.state = 'closed'
    }),
    sources: [],
    createBufferSource() {
      const source = { connect: vi.fn(), start: vi.fn() }
      ctx.sources.push(source)
      return source
    },
  }
  return ctx
}

describe('createAudio', () => {
  it('makes one context and shares it', () => {
    const create = vi.fn(() => fakeContext())
    const audio = createAudio(create)
    expect(audio.context()).toBe(audio.context())
    expect(create).toHaveBeenCalledTimes(1)
  })

  it('unlock resumes a suspended context and plays a silent buffer to open the output', () => {
    const ctx = fakeContext()
    const c = createAudio(() => ctx).unlock()
    expect(c).toBe(ctx)
    expect(ctx.resume).toHaveBeenCalledTimes(1)
    expect(ctx.createBuffer).toHaveBeenCalledWith(1, 1, 48000)
    expect(ctx.sources[0].connect).toHaveBeenCalledWith(ctx.destination)
    expect(ctx.sources[0].start).toHaveBeenCalled()
  })

  it('unlock on a running context still plays the silent buffer but does not resume', () => {
    const ctx = fakeContext('running')
    const audio = createAudio(() => ctx)
    audio.context()
    audio.unlock()
    expect(ctx.resume).not.toHaveBeenCalled()
    expect(ctx.sources).toHaveLength(1)
  })

  it('warms the context on gestures until it runs, then stops resuming; the cleanup removes the listeners', async () => {
    const ctx = fakeContext()
    const create = vi.fn(() => ctx)
    const audio = createAudio(create)
    const target = new EventTarget()
    const stop = audio.warmOnGestures(target)
    expect(create).not.toHaveBeenCalled() // nothing until a gesture
    target.dispatchEvent(new Event('pointerup'))
    await Promise.resolve()
    expect(ctx.resume).toHaveBeenCalledTimes(1)
    target.dispatchEvent(new Event('keydown'))
    expect(ctx.resume).toHaveBeenCalledTimes(1)
    ctx.state = 'interrupted' // e.g. the phone was locked
    stop()
    target.dispatchEvent(new Event('pointerup'))
    expect(ctx.resume).toHaveBeenCalledTimes(1)
  })

  describe('replacing a context iOS broke', () => {
    function setup() {
      const made = []
      const doc = Object.assign(new EventTarget(), { visibilityState: 'visible' })
      let time = 0
      const audio = createAudio(() => (made.push(fakeContext()), made.at(-1)), { doc, now: () => time })
      return { made, doc, audio, wait: (ms) => (time += ms) }
    }

    it('keeps a working context', () => {
      const { made, audio } = setup()
      audio.unlock()
      made[0].state = 'running'
      audio.unlock()
      expect(made).toHaveLength(1)
    })

    it('replaces an interrupted context on the next tap', () => {
      const { made, audio } = setup()
      audio.unlock()
      made[0].state = 'interrupted'
      expect(audio.unlock()).toBe(made[1])
      expect(made[0].close).toHaveBeenCalled()
      expect(made[1].sources).toHaveLength(1)
    })

    it('replaces a context whose resume never finished', () => {
      const { made, audio, wait } = setup()
      audio.context().resume.mockImplementation(() => new Promise(() => {}))
      audio.unlock() // asks to resume; it never finishes
      wait(STUCK_MS - 1)
      expect(audio.unlock()).toBe(made[0]) // still waiting is fine for a moment
      wait(2)
      expect(audio.unlock()).toBe(made[1])
    })

    it('replaces a context that was open while the app was in the background, even if it says running', () => {
      const { made, doc, audio } = setup()
      audio.unlock()
      made[0].state = 'running'
      doc.visibilityState = 'hidden'
      doc.dispatchEvent(new Event('visibilitychange'))
      doc.visibilityState = 'visible'
      doc.dispatchEvent(new Event('visibilitychange'))
      expect(audio.unlock()).toBe(made[1])
      made[1].state = 'running'
      expect(audio.unlock()).toBe(made[1]) // once only
    })

    it('warming never replaces a context (a metronome may be playing on it)', () => {
      const { made, audio } = setup()
      const target = new EventTarget()
      audio.warmOnGestures(target)
      target.dispatchEvent(new Event('pointerup'))
      made[0].state = 'interrupted'
      target.dispatchEvent(new Event('pointerup'))
      expect(made).toHaveLength(1)
    })
  })
})
