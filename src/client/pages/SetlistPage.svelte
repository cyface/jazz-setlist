<script>
  import { tick, untrack } from 'svelte'
  import ArrangementDetail from '../components/ArrangementDetail.svelte'
  import Icon from '../components/Icon.svelte'
  import TuneBadges from '../components/TuneBadges.svelte'
  import TuneSearch from '../components/TuneSearch.svelte'
  import { api } from '../lib/api.js'
  import { connection } from '../lib/connection.svelte.js'
  import { editTuneHref, navigate, newTuneHref } from '../lib/router.js'
  import { findTune, recallPosition, rememberPosition } from '../lib/setlist-position.js'
  import { tunePageInstead } from '../lib/router.js'
  import { moveItem, numberSets } from '../../shared/setlist.js'

  /** `open` ({ index, arrangementId }): the tune to open once loaded (back from editing it). */
  let { id, open = null } = $props()

  let setlist = $state(null)
  let items = $state([])
  let arrangements = $state([])
  let error = $state('')
  let saving = $state(false)
  let selectedKey = $state(null)
  /** The tune opened most recently; stays highlighted in the list after going back to it. */
  let lastKey = $state(null)
  let listEl = $state()
  /** Edit mode: the rows get reorder/remove controls and break-note inputs; Details opens the info form. */
  let editing = $state(false)
  let editingInfo = $state(false)
  let info = $state({ name: '', showDate: '', venue: '', notes: '' })

  const numbered = $derived(numberSets(items))
  const tunes = $derived(numbered.filter((i) => i.kind === 'tune'))
  const selectedIndex = $derived(tunes.findIndex((t) => t.key === selectedKey))
  const selected = $derived(tunes[selectedIndex])
  const next = $derived(tunes[selectedIndex + 1])
  const inSetlist = $derived(new Set(tunes.map((t) => t.arrangement.id)))

  const toLocal = (item) => ({ key: item.id ?? crypto.randomUUID(), kind: item.kind, label: item.label ?? '', arrangement: item.arrangement })

  // The URL asked for a tune to open (back from editing it): open it once, and drop the request from the URL,
  // so reloading or reopening the app shows the setlist as usual. (The page is rebuilt for each route, so reading
  // the props once here is enough.)
  let opening = untrack(() => $state.snapshot(open))
  if (opening) history.replaceState(null, '', `#/setlists/${untrack(() => id)}`)

  /** The tune's own page, replacing this history entry so Back doesn't land here again. */
  const leaveFor = (hash) => location.replace(hash)

  function load() {
    // Offline, the setlist comes from the saved copy; the tune list (only needed to add tunes) can't load, and isn't needed.
    Promise.all([api.getSetlist(id), api.listArrangements().catch((e) => (e.offline ? [] : Promise.reject(e)))])
      .then(([s, a]) => {
        // Item ids are new after a save elsewhere: keep the open tune open (and its metronome playing) by position + tune.
        const keep = selected ? { index: selectedIndex, arrangementId: selected.arrangement.id } : opening
        const returning = opening
        opening = null
        setlist = s
        items = s.items.map(toLocal)
        arrangements = a
        resetInfo()
        lastKey = recallPosition(id, tunes)
        const key = keep && findTune(tunes, keep)?.key
        // Back from editing a tune that's no longer in this setlist: show the tune instead.
        const instead = tunePageInstead(returning, { tuneFound: Boolean(key) })
        if (instead) leaveFor(instead)
        else if (key) select(key)
        else {
          selectedKey = null
          revealCurrent()
        }
      })
      .catch((e) => {
        // Back from editing a tune in a setlist that's gone since: show the tune instead.
        const instead = tunePageInstead(opening, { status: e.status })
        if (instead) return leaveFor(instead)
        error = e.message
      })
  }
  load()

  /** Showing the saved copy (it has savedAt; the API's setlists don't). */
  const fromSavedCopy = $derived(Boolean(setlist?.savedAt))

  // Back online while showing the saved copy: load the real one (which may have changed elsewhere).
  $effect(() => {
    if (fromSavedCopy && !connection.offline) load()
  })
  // Offline, nothing can be saved, so leave edit mode.
  $effect(() => {
    if (connection.offline) {
      editing = false
      editingInfo = false
    }
  })

  function select(key) {
    selectedKey = key
    lastKey = key
    rememberPosition(id, tunes, key)
    revealCurrent()
  }

  function backToList() {
    selectedKey = null
    revealCurrent()
  }

  /** Scrolls the highlighted tune into view (after the list is shown again on phones). */
  async function revealCurrent() {
    await tick()
    listEl?.querySelector('.row.active')?.scrollIntoView({ block: 'nearest' })
  }

  // Saves replace all items, so they run one at a time, in order, each sending the items as they are by then.
  let saveQueue = Promise.resolve()
  let pendingSaves = 0
  function saveItems() {
    pendingSaves += 1
    saving = true
    error = ''
    saveQueue = saveQueue
      .then(() =>
        api.saveSetlistItems(
          id,
          items.map((i) => (i.kind === 'tune' ? { kind: 'tune', arrangementId: i.arrangement.id } : { kind: 'break', label: i.label })),
        ),
      )
      .catch((e) => {
        error = e.message
        load()
      })
      .finally(() => {
        pendingSaves -= 1
        saving = pendingSaves > 0
      })
  }

  function addTune(arrangement) {
    items.push({ key: crypto.randomUUID(), kind: 'tune', label: '', arrangement })
    saveItems()
  }

  function addBreak() {
    items.push({ key: crypto.randomUUID(), kind: 'break', label: '', arrangement: null })
    saveItems()
  }

  function move(index, to) {
    if (!editing) return
    items = moveItem(items, index, to)
    saveItems()
  }

  function remove(index) {
    if (!editing) return
    items.splice(index, 1)
    saveItems()
  }

  function resetInfo() {
    info = { name: setlist.name, showDate: setlist.showDate ?? '', venue: setlist.venue ?? '', notes: setlist.notes ?? '' }
  }

  function cancelInfo() {
    resetInfo()
    editingInfo = false
  }

  async function saveInfo(e) {
    e.preventDefault()
    try {
      setlist = await api.updateSetlist(id, $state.snapshot(info))
      editingInfo = false
    } catch (err) {
      error = err.message
    }
  }

  async function toggleArchived() {
    error = ''
    try {
      setlist = await api.setSetlistArchived(id, !setlist.archivedAt)
    } catch (err) {
      error = err.message
    }
  }

  async function deleteSetlist() {
    if (!confirm(`Delete setlist “${setlist.name}”? Tunes are kept.`)) return
    await api.deleteSetlist(id)
    navigate('/setlists')
  }

  const formatDate = (d) =>
    d ? new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }) : ''
  const formatSavedAt = (iso) => new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
  const startsSet = (index) => numbered[index].kind === 'tune' && numbered[index].number === 1
</script>

{#if error}<p class="error">{error}</p>{/if}

{#if setlist}
  <div class="split" class:has-selection={selected}>
    <section class="list-pane">
      {#if editingInfo}
        <form class="form" onsubmit={saveInfo}>
          <label class="field"><span>Name</span><input bind:value={info.name} required maxlength="200" /></label>
          <div class="grid">
            <label class="field"><span>Date</span><input type="date" bind:value={info.showDate} /></label>
            <label class="field"><span>Venue</span><input bind:value={info.venue} maxlength="200" /></label>
          </div>
          <label class="field"><span>Notes</span><textarea bind:value={info.notes} rows="3" maxlength="5000"></textarea></label>
          <div class="actions">
            <button class="primary" type="submit">Save</button>
            <button type="button" onclick={cancelInfo}>Cancel</button>
            <!-- Archive lives here, not in the toolbar, so it's hard to hit by accident. -->
            <button
              type="button"
              onclick={toggleArchived}
              title={setlist.archivedAt ? 'Move back to active setlists' : 'Keep it, but hide it from active setlists'}
            >
              <Icon name={setlist.archivedAt ? 'unarchive' : 'archive'} size={18} />
              {setlist.archivedAt ? 'Restore setlist' : 'Archive setlist'}
            </button>
            <button type="button" class="danger" onclick={deleteSetlist}>Delete setlist</button>
          </div>
        </form>
      {:else}
        <div class="toolbar">
          <div>
            <h1>{setlist.name}</h1>
            <p class="muted">{[formatDate(setlist.showDate), setlist.venue].filter(Boolean).join(' · ')}</p>
            {#if fromSavedCopy}
              <p class="muted saved-copy">Saved copy from {formatSavedAt(setlist.savedAt)}</p>
            {/if}
            {#if setlist.archivedAt}
              <p class="archived-tag"><Icon name="archive" size={16} /> Archived</p>
            {/if}
          </div>
          <div class="toolbar-actions">
            {#if connection.offline}
              <!-- Nothing can be saved offline. -->
            {:else if editing}
              <button onclick={() => (editingInfo = true)}><Icon name="edit" size={18} /> Details</button>
              <button class="primary" onclick={() => (editing = false)}>Done</button>
            {:else}
              <button onclick={() => (editing = true)}><Icon name="edit" size={18} /> Edit</button>
            {/if}
          </div>
        </div>
        {#if setlist.notes}<p class="notes">{setlist.notes}</p>{/if}
        {#if editing}<p class="muted edit-hint">Move and remove items with the buttons on each row. Changes save as you go.</p>{/if}
      {/if}

      <ol class="setlist" aria-busy={saving} bind:this={listEl}>
        {#each numbered as item, index (item.key)}
          {#if startsSet(index)}
            <li class="set-heading" aria-hidden="true">Set {item.set}</li>
          {/if}
          {#if item.kind === 'tune'}
            <li class="row tune" class:active={item.key === (selectedKey ?? lastKey)}>
              <button class="select" onclick={() => select(item.key)} aria-current={item.key === (selectedKey ?? lastKey) ? 'true' : undefined}>
                <span class="head">
                  <span class="n">{item.number}</span>
                  <span class="title">{item.arrangement.title}</span>
                </span>
                <span class="meta">
                  <TuneBadges arrangement={item.arrangement} compact />
                  <span class="tempo" title="Tempo (bpm)">{item.arrangement.tempo}<span class="sr-only">&nbsp;bpm</span></span>
                </span>
              </button>
              {#if editing}{@render rowActions(index)}{/if}
            </li>
          {:else}
            <li class="row set-break" class:editing>
              <Icon name="break" title="Set break" />
              <span class="break-label">Set break</span>
              {#if editing}
                <input
                  class="break-note"
                  bind:value={items[index].label}
                  onchange={saveItems}
                  placeholder="Note (e.g. 20 min)"
                  maxlength="100"
                  aria-label="Set break note"
                />
                {@render rowActions(index)}
              {:else if item.label}
                <span class="break-note-text">{item.label}</span>
              {/if}
            </li>
          {/if}
        {/each}
      </ol>

      {#if !connection.offline}
        <div class="add-bar">
          <TuneSearch {arrangements} {inSetlist} onpick={addTune} oncreate={(title) => (location.hash = newTuneHref(id, title))} />
          <button onclick={addBreak}><Icon name="break" size={18} /> Add set break</button>
        </div>
      {/if}
    </section>

    {#if selected}
      <section class="detail-pane">
        <div class="stepper">
          <button onclick={backToList} class="back-button"><Icon name="left" size={18} /> Setlist</button>
          <button onclick={() => select(tunes[selectedIndex - 1].key)} disabled={selectedIndex === 0}>
            <Icon name="left" size={18} /> Prev
          </button>
          <button class="next" onclick={() => select(next.key)} disabled={!next} title={next?.arrangement.title}>
            {#if next}
              <span class="next-title">
                Next{next.set !== selected.set ? ` (set ${next.set})` : ''}: <strong>{next.arrangement.title}</strong>
              </span>
            {:else}
              Last tune
            {/if}
            <Icon name="right" size={18} />
          </button>
        </div>
        <ArrangementDetail
          arrangement={selected.arrangement}
          heading="Set {selected.set} · Tune {selected.number}"
          editHref={editTuneHref(selected.arrangement.id, { setlistId: id, index: selectedIndex })}
          ontempo={(saved) => {
            for (const item of items) if (item.arrangement?.id === saved.id) item.arrangement.tempo = saved.tempo
          }}
        />
      </section>
    {/if}
  </div>
{/if}

{#snippet rowActions(index)}
  <span class="row-actions">
    <button class="icon-button" onclick={() => move(index, index - 1)} disabled={index === 0} aria-label="Move up">
      <Icon name="up" size={18} />
    </button>
    <button class="icon-button" onclick={() => move(index, index + 1)} disabled={index === items.length - 1} aria-label="Move down">
      <Icon name="down" size={18} />
    </button>
    <button class="icon-button" onclick={() => remove(index)} aria-label="Remove from setlist">
      <Icon name="close" size={18} />
    </button>
  </span>
{/snippet}

<style>
  .toolbar-actions {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: 0.4rem;
  }
  .archived-tag {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
    padding: 0.1rem 0.6rem;
    border-radius: 999px;
    background: var(--chip);
    color: var(--text-muted);
    font-size: 0.85rem;
    font-weight: 600;
  }
  .setlist {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 0.4rem;
    margin: 1rem 0;
    padding: 0;
    list-style: none;
  }
  .set-heading {
    margin-top: 0.5rem;
    font-size: 0.8rem;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--accent);
  }
  .tune {
    padding: 0;
  }
  .select {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: flex-start;
    gap: 0.6rem;
    flex: 1;
    min-width: 0;
    padding: 0.6rem 0.75rem;
    border: none;
    background: none;
    text-align: left;
    color: inherit;
  }
  /* Number + title: one item, so a long title wraps its own text beside the
     number instead of dropping onto a line of its own. */
  .head {
    display: flex;
    align-items: baseline;
    gap: 0.6rem;
    flex: 1 1 auto; /* fills the row so the tempo sits at the right edge */
    min-width: 0;
  }
  .n {
    flex: none;
    width: 1.5rem;
    color: var(--text-muted);
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }
  .title {
    min-width: 0;
    font-weight: 700;
    overflow-wrap: anywhere;
  }
  /* Badges + tempo wrap together and stay at the right edge. */
  .meta {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    margin-left: auto;
  }
  .tempo {
    min-width: 3ch; /* right-aligned in a fixed width so 2- and 3-digit tempos line up */
    color: var(--text-muted);
    font-variant-numeric: tabular-nums;
    text-align: right;
  }
  .row-actions {
    display: flex;
    gap: 0.2rem;
    padding-right: 0.4rem;
  }
  .set-break {
    border-style: dashed;
    color: var(--accent);
  }
  .break-label {
    font-weight: 700;
    white-space: nowrap;
  }
  .break-note-text {
    flex: 1;
    min-width: 0;
    color: var(--text-muted);
    overflow-wrap: anywhere;
  }
  .edit-hint {
    margin: 0.5rem 0 0;
    font-size: 0.9rem;
  }
  .break-note {
    flex: 1 1 6rem;
    min-width: 0;
    background: transparent;
  }
  /* Narrow phones (320px): the note input gets its own full-width line under
     the label and row actions, instead of pushing the actions off screen. */
  @media (max-width: 400px) {
    .set-break.editing {
      flex-wrap: wrap;
    }
    .set-break.editing .row-actions {
      margin-left: auto;
      padding-right: 0;
    }
    .set-break.editing .break-note {
      order: 1;
      flex-basis: 100%;
    }
  }
  .add-bar {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    gap: 0.75rem 1.25rem;
    margin-top: 0.5rem;
  }
  .stepper {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    margin-bottom: 1rem;
  }
  /* Sized to the next tune's name; wraps to its own row when it doesn't fit, and truncates past that. */
  .next {
    flex: 0 1 auto;
    min-width: 0;
  }
  .next :global(svg) {
    flex: none;
  }
  .next-title {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .notes {
    white-space: pre-wrap;
  }
</style>
