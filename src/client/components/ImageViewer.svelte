<script>
  import Icon from './Icon.svelte'

  /** Shows one image document full screen, in the app. Opening the file itself would strand the
      installed (standalone) app on the bare image: the file is inside the app's scope, so it opens in the
      app's own window, which has no back button. `open(src, alt, caption)` shows it; Close, Escape or a tap
      beside the image closes it. Tapping the image switches between fitting the screen and full size. */

  let dialog = $state()
  let image = $state(null)
  let fullSize = $state(false)

  export function open(src, alt, caption) {
    image = { src, alt, caption }
    fullSize = false
    dialog.showModal()
  }
</script>

<dialog
  bind:this={dialog}
  class="viewer"
  aria-label={image?.caption}
  onclose={() => (image = null)}
  onclick={(e) => e.target === e.currentTarget && dialog.close()}
>
  {#if image}
    <div class="bar">
      <span class="caption">{image.caption}</span>
      <button class="close" onclick={() => dialog.close()}><Icon name="close" size={18} /> Close</button>
    </div>
    <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
    <div class="scroller" onclick={(e) => e.target === e.currentTarget && dialog.close()}>
      <img
        class:full={fullSize}
        src={image.src}
        alt={image.alt}
        title={fullSize ? 'Fit to screen' : 'Full size'}
        onclick={() => (fullSize = !fullSize)}
      />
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
</style>
