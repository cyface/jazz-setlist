<script>
  import { untrack } from 'svelte'
  import ChoiceGroup from '../components/ChoiceGroup.svelte'
  import DocumentsEditor from '../components/DocumentsEditor.svelte'
  import SoloOrderEditor from '../components/SoloOrderEditor.svelte'
  import { api, OfflineError } from '../lib/api.js'
  import { tapTempo } from '../lib/metronome.js'
  import { ACCENT_OPTIONS, COUNT_IN_OPTIONS, ENTRY_OPTIONS, FEEL_OPTIONS, IMPLEMENT_OPTIONS } from '../lib/choices.js'
  import { afterEditPath, leaveForm, navigate } from '../lib/router.js'
  import { session } from '../lib/session.svelte.js'
  import { BEAT_UNITS, BEATS_PER_BAR_OPTIONS, COUNT_INS, parseTimeSignature } from '../../shared/attributes.js'

  /**
   * `from`: the setlist tune the form was opened from ({ setlistId, index }); Save and Cancel go back there.
   * `addTo` (a new tune only): the setlist whose search started it; Save adds the tune to the end of it and goes back
   * there with the tune open, Cancel goes back to the setlist. `title` prefills the title (what was searched for).
   */
  let { id, from = null, addTo = null, title = '' } = $props()

  const blank = () => ({
    title: untrack(() => (id ? '' : title)),
    composer: '',
    musicalKey: '',
    tempo: 120,
    feel: session.preferences.defaults.feel,
    drumImplement: session.preferences.defaults.drumImplement,
    drumsEntry: session.preferences.defaults.drumsEntry,
    ...parseTimeSignature(session.preferences.defaults.timeSignature),
    drumsEntryNote: '',
    accent: session.preferences.defaults.accent,
    countIn: COUNT_INS[0],
    soloOrder: [],
    notes: '',
    documents: [],
  })

  let form = $state(blank())
  let loading = $state(true)
  let saving = $state(false)
  let error = $state('')
  let taps = []
  /** A new tune saved, but not yet added to the setlist (that failed): saving again updates it and retries the add. */
  let created = $state(null)

  async function load() {
    try {
      if (!id) return
      const a = await api.getArrangement(id)
      form = { ...blank(), ...Object.fromEntries(Object.entries(a).map(([k, v]) => [k, v ?? ''])) }
    } catch (e) {
      error = e.message
    } finally {
      loading = false
    }
  }
  load()


  function tap() {
    const result = tapTempo(taps, performance.now())
    taps = result.taps
    if (result.bpm && result.bpm >= 20 && result.bpm <= 400) form.tempo = result.bpm
  }

  // "Come in at" and the solo intro share one note: a cue for one isn't kept as the other.
  function setDrumsEntry(entry) {
    if (entry !== form.drumsEntry) form.drumsEntryNote = ''
    form.drumsEntry = entry
  }

  async function save(e) {
    e.preventDefault()
    saving = true
    error = ''
    try {
      // Documents are saved as they're added and removed (DocumentsEditor), not with the form.
      const { documents: _documents, ...fields } = $state.snapshot(form)
      const payload = { ...fields, tempo: Number(form.tempo), beatsPerBar: Number(form.beatsPerBar), beatUnit: Number(form.beatUnit) }
      const tuneId = id ?? created
      const saved = tuneId ? await api.updateArrangement(tuneId, payload) : await api.createArrangement(payload)
      if (id || !addTo) return leaveForm(afterEditPath(saved.id, id ? from : null))
      const retrying = Boolean(created)
      created = saved.id
      try {
        leaveForm(afterEditPath(saved.id, { setlistId: addTo, index: await addToSetlist(saved.id, retrying) }))
      } catch (err) {
        error = `“${saved.title}” is saved, but wasn't added to the setlist: ${err.message.replace(/\.$/, '')}. Save tries again; Cancel goes to the tune.`
      }
    } catch (err) {
      error = err.message
    } finally {
      saving = false
    }
  }

  /**
   * Appends the new tune to `addTo`; resolves to its index among the setlist's tunes, as the setlist page counts them.
   * A retry first checks the setlist: the earlier add may have landed with only its answer lost. The check needs the
   * server's setlist: the saved offline copy (it has `savedAt`) can't show that add, so it stops the retry.
   */
  async function addToSetlist(tuneId, retrying) {
    const tuneIndex = (setlist) => setlist.items.filter((i) => i.kind === 'tune').findLastIndex((i) => i.arrangement?.id === tuneId)
    if (retrying) {
      const current = await api.getSetlist(addTo)
      if (current.savedAt) throw new OfflineError('Could not reach the server to check the setlist')
      const index = tuneIndex(current)
      if (index >= 0) return index
    }
    return tuneIndex(await api.addTuneToSetlist(addTo, tuneId))
  }

  // Once the new tune is saved (its add to the setlist failed), Cancel goes to the tune rather than dropping it silently.
  const cancelPath = $derived(
    id ? afterEditPath(id, from) : created ? afterEditPath(created) : addTo ? `/setlists/${addTo}` : '/',
  )

  async function remove() {
    if (!confirm(`Delete “${form.title}”? It will also be removed from any setlists.`)) return
    try {
      await api.deleteArrangement(id)
      navigate('/')
    } catch (err) {
      error = err.message
    }
  }
</script>

<section class="narrow">
  <h1>{id ? 'Edit tune' : 'New tune'}</h1>
  {#if !id && addTo}<p class="muted">Saving adds it to the end of the setlist.</p>{/if}

  {#if loading}
    <p class="muted">Loading…</p>
  {:else}
    <form onsubmit={save} class="form">
      <label class="field wide">
        <span>Title</span>
        <input bind:value={form.title} required maxlength="200" />
      </label>
      <div class="grid">
        <label class="field">
          <span>Composer</span>
          <input bind:value={form.composer} maxlength="200" />
        </label>
        <label class="field">
          <span>Key</span>
          <input bind:value={form.musicalKey} maxlength="20" placeholder="e.g. Bb, Gm" />
        </label>
        <label class="field">
          <span>Tempo (bpm)</span>
          <span class="inline">
            <input type="number" bind:value={form.tempo} min="20" max="400" required />
            <button type="button" onclick={tap}>Tap</button>
          </span>
        </label>
        <div class="field">
          <span id="time-signature">Time signature</span>
          <span class="inline time-signature" role="group" aria-labelledby="time-signature">
            <select bind:value={form.beatsPerBar} aria-label="Beats per bar">
              {#each BEATS_PER_BAR_OPTIONS as n (n)}<option value={n}>{n}</option>{/each}
            </select>
            <span aria-hidden="true">/</span>
            <select bind:value={form.beatUnit} aria-label="Beat unit">
              {#each BEAT_UNITS as n (n)}<option value={n}>{n}</option>{/each}
            </select>
          </span>
        </div>
      </div>

      <ChoiceGroup legend="Feel" name="feel" options={FEEL_OPTIONS} bind:value={form.feel} />
      <ChoiceGroup legend="Drums play with" name="implement" options={IMPLEMENT_OPTIONS} bind:value={form.drumImplement} />
      <ChoiceGroup legend="Drums" name="entry" options={ENTRY_OPTIONS} bind:value={() => form.drumsEntry, setDrumsEntry} />
      {#if form.drumsEntry === 'later'}
        <label class="field">
          <span>Drums come in at</span>
          <input bind:value={form.drumsEntryNote} maxlength="200" placeholder="e.g. bridge of the first head" />
        </label>
      {:else if form.drumsEntry === 'solo_intro'}
        <label class="field">
          <span>Solo intro</span>
          <input bind:value={form.drumsEntryNote} maxlength="200" placeholder="e.g. 8 bars, then the band comes in" />
        </label>
      {/if}

      <ChoiceGroup legend="Count in" name="count-in" options={COUNT_IN_OPTIONS} bind:value={form.countIn} />
      {#if Number(form.beatsPerBar) % 2 === 0}
        <ChoiceGroup legend="Metronome accent" name="accent" options={ACCENT_OPTIONS} bind:value={form.accent} />
      {/if}

      <fieldset class="plain">
        <legend>Solo order</legend>
        <SoloOrderEditor bind:soloOrder={form.soloOrder} />
      </fieldset>

      <label class="field">
        <span>Notes</span>
        <textarea bind:value={form.notes} rows="4" maxlength="5000"></textarea>
      </label>

      <fieldset class="plain">
        <legend>Documents</legend>
        {#if id}
          <DocumentsEditor arrangementId={id} bind:documents={form.documents} />
        {:else}
          <p class="muted">Save the tune first, then edit it to attach lead sheets and other documents.</p>
        {/if}
      </fieldset>

      {#if error}<p class="error">{error}</p>{/if}

      <div class="actions">
        <button class="primary" type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save'}</button>
        <a
          class="button"
          href={`#${cancelPath}`}
          onclick={(e) => {
            e.preventDefault()
            leaveForm(cancelPath)
          }}>Cancel</a
        >
        {#if id}<button type="button" class="danger" onclick={remove}>Delete</button>{/if}
      </div>
    </form>
  {/if}
</section>

<style>
  .time-signature {
    align-items: center;
  }
  .time-signature select {
    flex: 1;
  }
</style>
