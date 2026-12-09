<script>
  import Icon from './Icon.svelte'
  import { searchTunes } from '../lib/search.js'

  /**
   * `inSetlist`: arrangement ids already in the setlist, marked in the results. `onpick(arrangement)` adds one.
   * `oncreate(title)`, when given, adds a last option, "New tune", for a tune that isn't there yet.
   */
  let { arrangements, inSetlist = new Set(), onpick, oncreate = null } = $props()

  const uid = $props.id()
  let query = $state('')
  let active = $state(0)
  let input = $state()
  let wrapper = $state()
  let focused = $state(false)

  const results = $derived(searchTunes(arrangements, query))
  const open = $derived(focused && query.trim() !== '')
  /** The options: the matches, then "New tune" (index `results.length`) when it's offered. */
  const optionCount = $derived(results.length + (oncreate ? 1 : 0))
  const creating = $derived(Boolean(oncreate) && active === results.length)

  // The search sits at the bottom of the setlist: keep the box and its matches on screen as they change.
  // Scrolling the wrapper (box first) keeps the box visible when the matches don't all fit above a phone keyboard.
  $effect(() => {
    if (open && results) wrapper.scrollIntoView({ block: 'nearest' })
  })

  function pick(arrangement) {
    onpick(arrangement)
    query = ''
    active = 0
    input.focus() // ready for the next tune
  }

  function create() {
    oncreate(query.trim())
  }

  function onkeydown(e) {
    if (e.key === 'ArrowDown' && optionCount) {
      e.preventDefault()
      active = (active + 1) % optionCount
    } else if (e.key === 'ArrowUp' && optionCount) {
      e.preventDefault()
      active = (active - 1 + optionCount) % optionCount
    } else if (e.key === 'Enter' && query.trim() && creating) {
      e.preventDefault()
      create()
    } else if (e.key === 'Enter' && results[active]) {
      e.preventDefault()
      pick(results[active])
    } else if (e.key === 'Escape') {
      query = ''
    }
  }
</script>

<div class="tune-search" bind:this={wrapper}>
  <input
    bind:this={input}
    bind:value={query}
    oninput={() => (active = 0)}
    onfocus={() => (focused = true)}
    onblur={() => (focused = false)}
    {onkeydown}
    type="search"
    placeholder="Add a tune: search by title or composer"
    autocomplete="off"
    role="combobox"
    aria-autocomplete="list"
    aria-label="Search tunes to add"
    aria-expanded={open}
    aria-controls="{uid}-results"
    aria-activedescendant={open && optionCount ? `${uid}-${active}` : undefined}
  />
  {#if open}
    <ul id="{uid}-results" class="results" role="listbox" aria-label="Matching tunes">
      {#each results as a, i (a.id)}
        <li
          id="{uid}-{i}"
          role="option"
          aria-selected={i === active}
          class:active={i === active}
          onmousedown={(e) => e.preventDefault()}
          onclick={() => pick(a)}
          onmouseenter={() => (active = i)}
        >
          <span class="title">{a.title}</span>
          {#if inSetlist.has(a.id)}<span class="muted in">in setlist</span>{/if}
          <span class="muted tempo" title="Tempo (bpm)">{a.tempo}<span class="sr-only">&nbsp;bpm</span></span>
        </li>
      {:else}
        <li class="muted none" role="presentation">No tunes match “{query.trim()}”.</li>
      {/each}
      {#if oncreate}
        <li
          id="{uid}-{results.length}"
          role="option"
          aria-selected={creating}
          class="new"
          class:active={creating}
          onmousedown={(e) => e.preventDefault()}
          onclick={create}
          onmouseenter={() => (active = results.length)}
        >
          <Icon name="plus" size={16} />
          <span>New tune “<span class="title">{query.trim()}</span>”</span>
        </li>
      {/if}
    </ul>
  {/if}
</div>

<style>
  .tune-search {
    flex: 1 1 16rem;
    min-width: 0;
  }
  input {
    margin: 0;
  }
  .results {
    display: grid;
    gap: 0.25rem;
    margin: 0.4rem 0 0;
    padding: 0.3rem;
    list-style: none;
    border: 1px solid var(--border);
    border-radius: var(--radius);
    background: var(--bg-raised);
  }
  li[role='option'] {
    display: flex;
    align-items: baseline;
    gap: 0.6rem;
    padding: 0.55rem 0.6rem;
    border-radius: calc(var(--radius) - 0.2rem);
    cursor: pointer;
  }
  li.active {
    background: var(--hover);
    box-shadow: inset 3px 0 0 var(--accent);
  }
  .title {
    font-weight: 700;
  }
  .in {
    font-size: 0.85rem;
  }
  .tempo {
    min-width: 3ch;
    margin-left: auto;
    text-align: right;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  li.new {
    align-items: center;
    color: var(--accent);
  }
  .none {
    padding: 0.55rem 0.6rem;
  }
</style>
