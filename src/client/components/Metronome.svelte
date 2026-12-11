<script>
  import { onDestroy, untrack } from 'svelte'
  import Icon from './Icon.svelte'
  import { createMetronome, isAccent, isStartStopKey, spaceToggles } from '../lib/metronome.js'
  import { session, soundOn } from '../lib/session.svelte.js'

  /** `accent` and `countIn` are the tune's (set on its form). `onTempoChange(bpm)`: the tempo was nudged
      here; called once the nudges settle (SAVE_DELAY_MS), or right away when the metronome goes away.
      The callback and tempo given when the metronome is made are the ones used: by the time it goes away
      (Next in a setlist) its props may already be the next tune's. */
  let { tempo, beatsPerBar = 4, accent = 'one', countIn = undefined, onTempoChange = undefined } = $props()

  const SAVE_DELAY_MS = 800

  const report = untrack(() => onTempoChange)
  // The tune's tempo as last saved or reported. Nudges are passed to `report`, which saves them.
  let base = untrack(() => tempo)
  let bpm = $state(base)
  let playing = $state(false)
  let active = $state(-1)
  let wakeLock
  let saveTimer
  // The preference (Preferences page), unless the mute button here overrode it this session.
  const sound = $derived(soundOn())

  const metronome = createMetronome({
    getSettings: () => ({ bpm, beatsPerBar, accent, sound }),
    onBeat: (beat) => (active = beat),
    // The OS paused the audio (the app went to the background): show it as stopped, so one tap restarts it.
    onStop: () => released(),
  })

  async function start() {
    playing = await metronome.start()
    if (!playing) return
    wakeLock = await navigator.wakeLock?.request('screen').catch(() => undefined)
  }

  function released() {
    playing = false
    wakeLock?.release()
    wakeLock = undefined
  }

  function stop() {
    metronome.stop()
    released()
  }

  const toggle = () => (playing ? stop() : start())

  function toggleSound() {
    session.soundOverride = !sound
    if (session.soundOverride) metronome.unlock()
  }

  function saveTempo() {
    clearTimeout(saveTimer)
    saveTimer = undefined
    if (bpm === base) return
    base = bpm
    report?.(bpm)
  }

  // A new tempo for the same tune (the setlist reloaded, or a save came back) is followed, unless a nudge
  // is waiting to be saved: that one is newer.
  $effect.pre(() => {
    const t = tempo
    untrack(() => {
      if (saveTimer || t === base) return
      base = t
      bpm = t
    })
  })

  function nudge(delta) {
    bpm = Math.min(400, Math.max(20, bpm + delta))
    clearTimeout(saveTimer)
    saveTimer = setTimeout(saveTempo, SAVE_DELAY_MS)
  }

  // Space (or a pedal that sends it) starts and stops, even with a button focused after a tap. The time of
  // the last Space press, so a held key or pedal toggles once (spaceToggles).
  let lastSpace

  function onKeydown(e) {
    if (!isStartStopKey(e)) return
    e.preventDefault() // the focused button is not pressed too, and the page doesn't scroll
    const toggles = spaceToggles(e, lastSpace)
    lastSpace = e.timeStamp
    if (toggles) toggle()
  }

  // Some browsers press a focused button on Space's keyup.
  function onKeyup(e) {
    if (isStartStopKey(e)) e.preventDefault()
  }

  onDestroy(() => {
    if (saveTimer) saveTempo()
    stop()
    metronome.destroy()
  })
</script>

<svelte:window onkeydown={onKeydown} onkeyup={onKeyup} />

<section class="metronome" aria-label="Metronome">
  {#if countIn}
    <p class="count-in">Count in <strong>{countIn}</strong></p>
  {/if}
  <div class="beats" style:--beats={beatsPerBar}>
    {#each { length: beatsPerBar } as _, i (i)}
      <div class="beat" class:on={active === i} class:accent={isAccent(i, beatsPerBar, accent)}>
        <span>{i + 1}</span>
      </div>
    {/each}
  </div>

  <div class="controls">
    <button class="play" class:playing onclick={toggle} aria-label={playing ? 'Stop metronome' : 'Start metronome'}>
      <Icon name={playing ? 'stop' : 'play'} size={28} />
    </button>
    <div class="tempo">
      <button onclick={() => nudge(-1)} aria-label="Slower">−</button>
      <output aria-live="polite"><strong>{bpm}</strong> bpm</output>
      <button onclick={() => nudge(1)} aria-label="Faster">+</button>
      <button
        class="mute"
        class:selected={!sound}
        aria-pressed={!sound}
        aria-label="Mute metronome"
        title={sound ? 'Mute (the beat lights keep flashing)' : 'Unmute'}
        onclick={toggleSound}
      >
        <Icon name={sound ? 'sound' : 'muted'} />
      </button>
    </div>
  </div>
</section>

<style>
  .metronome {
    container: metronome / inline-size;
    display: grid;
    gap: 1rem;
    padding: 1rem;
    border-radius: var(--radius);
    background: var(--bg-raised);
    border: 1px solid var(--border);
  }
  .beats {
    display: grid;
    grid-template-columns: repeat(var(--beats), 1fr);
    gap: 0.5rem;
  }
  .beat {
    display: grid;
    place-items: end start;
    aspect-ratio: 1;
    max-height: 7rem;
    padding: 0.4rem 0.5rem;
    border-radius: 0.5rem;
    background: var(--beat-off);
    color: var(--text-muted);
    font-size: 0.85rem;
    font-weight: 700;
    transition: background 120ms ease-out, transform 120ms ease-out;
  }
  .beat.accent {
    outline: 2px solid var(--beat-accent);
    outline-offset: -2px;
  }
  .beat.on {
    background: var(--beat-on);
    color: var(--bg);
    transform: scale(1.04);
    transition: none;
  }
  .beat.on.accent {
    background: var(--beat-accent);
  }
  .controls {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.75rem;
  }
  .play {
    width: 3.5rem;
    height: 3.5rem;
    border-radius: 50%;
    background: var(--accent);
    color: var(--bg);
    border: none;
  }
  .play.playing {
    background: var(--danger);
  }
  .tempo {
    display: flex;
    align-items: center;
    gap: 0.5rem;
  }
  .tempo button {
    width: 2.5rem;
    height: 2.5rem;
    font-size: 1.25rem;
  }
  output strong {
    font-size: 1.5rem;
    font-variant-numeric: tabular-nums;
  }
  .tempo .mute {
    width: 2.75rem;
    margin-left: 0.75rem;
    padding: 0;
    display: grid;
    place-items: center;
    font-size: inherit;
  }
  .mute.selected {
    position: relative;
    border-color: var(--accent);
    color: var(--accent);
    background: color-mix(in srgb, var(--accent) 12%, var(--bg-raised));
  }
  .count-in {
    margin: 0;
    color: var(--text-muted);
  }
  .count-in strong {
    color: var(--text);
    font-size: 1.15rem;
    letter-spacing: 0.04em;
  }
  /* Narrow metronome (phones, and the tune detail column on desktop): play and tempo don't fit
     on one row, so stack them: a big start/stop that's easy to hit on a gig, then tempo and mute. */
  @container metronome (max-width: 32rem) {
    .play {
      flex: 1 0 100%;
      height: 4.5rem;
      border-radius: var(--radius);
    }
    .play :global(.icon) {
      width: 2.75rem;
      height: 2.75rem;
    }
    .tempo {
      flex: 1 0 100%;
    }
    .tempo output {
      flex: 1;
      text-align: center;
    }
    .tempo button {
      width: 3rem;
      height: 3rem;
    }
  }
</style>
