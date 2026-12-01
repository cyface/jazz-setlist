// One AudioContext for the whole app, because of how iOS (above all the home-screen app) treats Web Audio:
// - Starting a context takes a noticeable moment. With a context per metronome, every tune's first press
//   (and every tune after Next in a setlist) waited for it; a shared, already running context starts at once.
// - Audio may start only inside a tap, and resume() alone doesn't always open the audio output there:
//   a sound played in that tap does, so `unlock()` plays a silent one-sample buffer. Without it, a metronome
//   started muted could stay silent when unmuted later.
// - Going to the background or locking the phone suspends ("interrupts") the context. In the home-screen app
//   such a context can stay silent for good (resume() never finishes, or it says "running" and plays nothing),
//   so `unlock()` replaces a context that is interrupted, stuck resuming, or was open while the app was hidden.

/** How long a resume may take before the next tap gives up on that context. */
export const STUCK_MS = 1000

/** `create` makes an AudioContext; `doc` reports the app going to the background. */
export function createAudio(create = () => new AudioContext(), { doc = globalThis.document, now = () => Date.now() } = {}) {
  let ctx
  let resumeAskedAt = null
  // The app was in the background since this context last ran.
  let stale = false

  doc?.addEventListener('visibilitychange', () => {
    if (doc.visibilityState === 'hidden' && ctx) stale = true
  })

  const context = () => (ctx ??= create())

  function resume() {
    if (ctx.state === 'running') return
    resumeAskedAt ??= now()
    ctx.resume().then(
      () => (resumeAskedAt = null),
      () => {},
    )
  }

  function broken() {
    if (!ctx) return false
    if (stale || ctx.state === 'interrupted' || ctx.state === 'closed') return true
    return ctx.state !== 'running' && resumeAskedAt !== null && now() - resumeAskedAt > STUCK_MS
  }

  return {
    context,
    /** Call synchronously in a tap or key handler: gives a working, resuming context and opens the audio output. */
    unlock() {
      if (broken()) {
        ctx.close?.().catch(() => {})
        ctx = undefined
        resumeAskedAt = null
      }
      stale = false
      const c = context()
      resume()
      const source = c.createBufferSource()
      source.buffer = c.createBuffer(1, 1, c.sampleRate)
      source.connect(c.destination)
      source.start()
      return c
    },
    /** Resumes (or creates) the context on taps and key presses, so it is already running when play is pressed.
        It never replaces a context: a metronome may be playing on it. */
    warmOnGestures(target = window) {
      const warm = () => {
        context()
        resume()
      }
      const options = { capture: true, passive: true }
      // The events that count as a user gesture for audio: pointerup (touch), pointerdown (mouse) and keydown.
      const types = ['pointerup', 'pointerdown', 'keydown']
      for (const type of types) target.addEventListener(type, warm, options)
      return () => {
        for (const type of types) target.removeEventListener(type, warm, options)
      }
    },
  }
}

export const audio = createAudio()
