// Web Audio lookahead scheduler: a timer schedules clicks slightly ahead on the
// audio clock (sample-accurate); requestAnimationFrame lights each beat square
// when the audio clock reaches that click's time.
import { holdReload as defaultHoldReload } from './reload-guard.js'
import { audio as defaultAudio } from './audio.js'

export const LOOKAHEAD_MS = 25
export const SCHEDULE_AHEAD_S = 0.1

/** `accent`: a tune's accent (ACCENTS in attributes.js); 2 and 4 needs an even number of beats per bar. */
export function isAccent(beat, beatsPerBar, accent) {
  if (accent === 'two_four' && beatsPerBar % 2 === 0) return beat % 2 === 1
  return beat === 0
}

export function planBeats({ nextTime, beat, until, bpm, beatsPerBar }) {
  const step = 60 / bpm
  const events = []
  let b = beat % beatsPerBar
  let time = nextTime
  while (time < until) {
    events.push({ beat: b, time })
    time += step
    b = (b + 1) % beatsPerBar
  }
  return { events, nextTime: time, beat: b }
}

/** Whether the audio clock stood still while the app was in the background: the OS paused the sound
    (iOS does when another app opens), though the scheduler would carry on as if it were playing. */
export function pausedWhileHidden({ audioElapsed, wallElapsed }) {
  return wallElapsed > 1 && audioElapsed < wallElapsed / 2
}

export function createMetronome({
  getSettings,
  onBeat,
  // Called when the metronome stops by itself (the OS paused the audio), not on stop().
  onStop = () => {},
  doc = globalThis.document,
  now = () => performance.now(),
  // The app's shared AudioContext (lib/audio.js).
  audio = defaultAudio,
  // A new release must not reload the page mid-tune: hold it until the metronome stops.
  holdReload = defaultHoldReload,
}) {
  let ctx
  let releaseReload
  let timer
  let frame
  let nextTime = 0
  let beat = 0
  let queue = []
  // Counts starts and stops, so a start that waited on the audio context gives way to a later start or stop.
  let run = 0
  // The audio and wall clocks when the app went to the background while playing.
  let hiddenAt = null

  /** The OS suspended or interrupted the audio (another app, a call, the lock screen): stop, so the
      play button doesn't stay on "stop" with nothing playing. */
  function halt() {
    if (!timer) return
    stopPlaying()
    onStop()
  }

  const onStateChange = () => {
    if (ctx.state !== 'running') halt()
  }

  /** Follows `c` for suspends and interruptions instead of the previous context. */
  function watch(c) {
    ctx?.removeEventListener?.('statechange', onStateChange)
    ctx = c
    ctx.addEventListener?.('statechange', onStateChange)
  }

  function onVisibilityChange() {
    if (!timer) return
    if (doc.visibilityState === 'hidden') {
      hiddenAt = { audio: ctx.currentTime, wall: now() }
      return
    }
    const since = hiddenAt
    hiddenAt = null
    if (ctx.state !== 'running') return halt()
    if (since && pausedWhileHidden({ audioElapsed: ctx.currentTime - since.audio, wallElapsed: (now() - since.wall) / 1000 })) halt()
  }
  doc?.addEventListener('visibilitychange', onVisibilityChange)

  function stopPlaying() {
    run++
    clearInterval(timer)
    timer = undefined
    cancelAnimationFrame(frame)
    queue = []
    hiddenAt = null
    ctx?.removeEventListener?.('statechange', onStateChange)
    onBeat(-1)
    releaseReload?.()
    releaseReload = undefined
  }

  function click(time, accent) {
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.frequency.value = accent ? 1760 : 1100
    gain.gain.setValueAtTime(0.0001, time)
    gain.gain.exponentialRampToValueAtTime(accent ? 1 : 0.55, time + 0.002)
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.05)
    osc.connect(gain).connect(ctx.destination)
    osc.start(time)
    osc.stop(time + 0.06)
  }

  function schedule() {
    const { bpm, beatsPerBar, accent, sound = true } = getSettings()
    const plan = planBeats({ nextTime, beat, until: ctx.currentTime + SCHEDULE_AHEAD_S, bpm, beatsPerBar })
    for (const e of plan.events) {
      // Muted: same timing and beat lights, just no click.
      if (sound) click(e.time, isAccent(e.beat, beatsPerBar, accent))
      queue.push(e)
    }
    nextTime = plan.nextTime
    beat = plan.beat
  }

  function draw() {
    let current
    while (queue.length && queue[0].time <= ctx.currentTime) current = queue.shift()
    if (current) onBeat(current.beat)
    frame = requestAnimationFrame(draw)
  }

  return {
    /** Starts playing (once, however often it's called); false if a stop came while the audio context resumed. */
    async start() {
      if (timer) return true
      const thisRun = ++run
      // Before any await, while still inside the tap: iOS opens the audio output only there.
      const c = audio.unlock()
      await c.resume()
      if (thisRun !== run) return Boolean(timer)
      watch(c)
      beat = 0
      queue = []
      nextTime = ctx.currentTime + 0.05
      schedule()
      timer = setInterval(schedule, LOOKAHEAD_MS)
      frame = requestAnimationFrame(draw)
      releaseReload ??= holdReload()
      return true
    },
    stop() {
      stopPlaying()
    },
    /** Unmuting: reopens the audio output, which iOS may have closed while nothing played. Call in the tap. */
    unlock() {
      if (!timer) return
      const c = audio.unlock()
      if (c === ctx) return
      // The old context was broken and replaced: carry on from the current beat on the new clock.
      watch(c)
      queue = []
      nextTime = ctx.currentTime + 0.05
    },
    /** Stops; the shared AudioContext stays open for the next tune. */
    destroy() {
      stopPlaying()
      doc?.removeEventListener('visibilitychange', onVisibilityChange)
    },
  }
}

const TAP_RESET_MS = 2000

/** Tap tempo: returns the BPM from the average of recent tap intervals, or null. */
export function tapTempo(taps, now) {
  const recent = [...taps.filter((t) => now - t < TAP_RESET_MS), now].slice(-6)
  if (recent.length < 2) return { taps: recent, bpm: null }
  const avg = (recent.at(-1) - recent[0]) / (recent.length - 1)
  return { taps: recent, bpm: Math.round(60000 / avg) }
}

/** A held pedal or key sends Space again and again (the STOMP Mini every 250 ms), as key repeats or as
    separate presses. Only a press at least this long after the previous Space press toggles. */
export const SPACE_REPEAT_MS = 300

/** Whether a Space key event is the metronome's start/stop: anywhere, a focused button included, except
    while typing in a field or inside a pop-up menu (a `dialog` or `[role="menu"]`), where Space keeps its
    own meaning. */
export function isStartStopKey(e) {
  if (e.code !== 'Space' && e.key !== ' ') return false
  const target = e.target
  if (typeof target?.closest !== 'function') return true
  return !target.isContentEditable && !target.closest('input, textarea, select, dialog, [role="menu"]')
}

/** Whether this Space press toggles start/stop: not a key repeat, and not within SPACE_REPEAT_MS of the
    previous Space press (`last`, an event timeStamp in ms, or undefined), toggled or not, so a held
    pedal's presses every 250 ms toggle once. */
export function spaceToggles(e, last) {
  return !e.repeat && (last === undefined || e.timeStamp - last >= SPACE_REPEAT_MS)
}
