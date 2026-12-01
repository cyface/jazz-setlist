// One AudioContext for the whole app, because of how iOS (above all the home-screen app) treats Web Audio:
// - Starting a context takes a noticeable moment. With a context per metronome, every tune's first press
//   (and every tune after Next in a setlist) waited for it; a shared, already running context starts at once.
// - Audio may start only inside a tap, and resume() alone doesn't always open the audio output there:
//   a sound played in that tap does, so `unlock()` plays a silent one-sample buffer. Without it, a metronome
//   started muted could stay silent when unmuted later.
// - Going to the background or locking the phone suspends ("interrupts") the context; only a tap brings it back.

/** `create` makes the AudioContext, the first time one is needed. */
export function createAudio(create = () => new AudioContext()) {
  let ctx

  const context = () => (ctx ??= create())
  const running = () => ctx?.state === 'running'

  return {
    context,
    /** Call synchronously in a tap or key handler: resumes the context and opens the audio output. */
    unlock() {
      const c = context()
      if (!running()) c.resume().catch(() => {})
      const source = c.createBufferSource()
      source.buffer = c.createBuffer(1, 1, c.sampleRate)
      source.connect(c.destination)
      source.start()
      return c
    },
    /** Resumes (or creates) the context on taps and key presses, so it is already running when play is pressed. */
    warmOnGestures(target = window) {
      const warm = () => {
        if (!running()) context().resume().catch(() => {})
      }
      const options = { capture: true, passive: true }
      // The events that count as a user gesture for audio: pointerup (touch), pointerdown (mouse) and keydown.
      for (const type of ['pointerup', 'pointerdown', 'keydown']) target.addEventListener(type, warm, options)
      return () => {
        for (const type of ['pointerup', 'pointerdown', 'keydown']) target.removeEventListener(type, warm, options)
      }
    },
  }
}

export const audio = createAudio()
