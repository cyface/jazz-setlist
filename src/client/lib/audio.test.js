import { describe, expect, it, vi } from 'vitest'
import { createAudio } from './audio.js'

function fakeContext(state = 'suspended') {
  const ctx = {
    state,
    sampleRate: 48000,
    destination: {},
    resume: vi.fn(async () => {
      ctx.state = 'running'
    }),
    createBuffer: vi.fn(() => ({})),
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
})
