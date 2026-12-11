<script>
  import Icon from './Icon.svelte'

  /** Shows an image or PDF document full screen, in the app. Opening the file itself would strand the
      installed (standalone) app on it: the file is inside the app's scope, so it opens in the app's own window,
      which has no back button. `open({ kind: 'image' | 'pdf', src, alt, caption })` shows it; Close, Escape or a
      tap beside it closes it. Tapping the document switches between fitting the screen and full size.
      PDF pages are drawn with PDF.js (`lib/pdf-render.js`), loaded the first time a PDF is opened. */

  let dialog = $state()
  let shown = $state(null)
  let fullSize = $state(false)
  let status = $state('') // PDF: 'loading' | 'ready' | 'failed'
  let pages = $state()

  export function open(doc) {
    shown = doc
    fullSize = false
    status = doc.kind === 'pdf' ? 'loading' : ''
    dialog.showModal()
  }

  // Draws the PDF once its pages container is on the page; closing (or another document) stops it.
  $effect(() => {
    if (shown?.kind !== 'pdf' || !pages) return
    const controller = new AbortController()
    const { signal } = controller
    import('../lib/pdf-render.js')
      .then(({ renderPdf }) => renderPdf(shown.src, pages, { signal }))
      .then(
        () => !signal.aborted && (status = 'ready'),
        () => !signal.aborted && (status = 'failed'),
      )
    return () => controller.abort()
  })
</script>

<dialog
  bind:this={dialog}
  class="viewer"
  aria-label={shown?.caption}
  onclose={() => (shown = null)}
  onclick={(e) => e.target === e.currentTarget && dialog.close()}
>
  {#if shown}
    <div class="bar">
      <span class="caption">{shown.caption}</span>
      <button class="close" onclick={() => dialog.close()}><Icon name="close" size={18} /> Close</button>
    </div>
    <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
    <div class="scroller" onclick={(e) => e.target === e.currentTarget && dialog.close()}>
      {#if shown.kind === 'pdf'}
        {#if status === 'loading'}<p class="status" role="status">Loading PDF…</p>{/if}
        {#if status === 'failed'}
          <p class="status" role="alert">
            Couldn't open this PDF. If you're offline, try again when you're back online; otherwise reload the app.
          </p>
        {/if}
        <!-- svelte-ignore a11y_click_events_have_key_events -->
        <div
          class="pages"
          class:full={fullSize}
          role="document"
          aria-label={shown.alt}
          aria-busy={status === 'loading'}
          bind:this={pages}
          onclick={() => (fullSize = !fullSize)}
        ></div>
      {:else}
        <img
          class:full={fullSize}
          src={shown.src}
          alt={shown.alt}
          title={fullSize ? 'Fit to screen' : 'Full size'}
          onclick={() => (fullSize = !fullSize)}
        />
      {/if}
    </div>
  {/if}
</dialog>

<style>
  .viewer {
    width: 100vw;
    max-width: none;
    height: 100dvh;
    max-height: none;
    margin: 0;
    padding: 0;
    border: 0;
    background: var(--bg);
    color: var(--text);
  }
  .viewer[open] {
    display: flex;
    flex-direction: column;
  }
  .viewer::backdrop {
    background: var(--backdrop);
  }
  .bar {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    padding: calc(0.5rem + env(safe-area-inset-top)) calc(0.75rem + env(safe-area-inset-right)) 0.5rem
      calc(0.75rem + env(safe-area-inset-left));
    border-bottom: 1px solid var(--border);
    background: var(--bg-raised);
  }
  .caption {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--text-muted);
  }
  .close {
    flex: none;
  }
  .scroller {
    flex: 1;
    overflow: auto;
    padding: 0.75rem 0.75rem calc(0.75rem + env(safe-area-inset-bottom));
    overscroll-behavior: contain;
  }
  .status {
    margin: 0 0 0.75rem;
    color: var(--text-muted);
    text-align: center;
  }
  img {
    display: block;
    max-width: 100%;
    height: auto;
    margin: 0 auto;
    cursor: zoom-in;
  }
  img.full {
    max-width: none;
    cursor: zoom-out;
  }
  .pages {
    display: grid;
    gap: 0.75rem;
    cursor: zoom-in;
  }
  .pages.full {
    width: 200%;
    cursor: zoom-out;
  }
  /* A PDF page is drawn on white, whatever the theme, like paper. */
  .pages :global(canvas) {
    display: block;
    width: 100%;
    height: auto;
    border: 1px solid var(--border);
  }
</style>
