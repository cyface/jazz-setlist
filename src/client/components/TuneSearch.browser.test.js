import { expect, it, vi } from 'vitest'
import { render } from 'vitest-browser-svelte'
import { userEvent } from 'vitest/browser'
import TuneSearch from './TuneSearch.svelte'
import { BLUE_BOSSA, SO_WHAT } from '../test/fixtures.js'

it('keeps the first match selected when the matches open under a resting mouse pointer', async () => {
  const screen = await render(TuneSearch, { arrangements: [BLUE_BOSSA, SO_WHAT], onpick: vi.fn(), oncreate: vi.fn() })
  const search = screen.getByRole('combobox', { name: 'Search tunes to add' })
  const first = screen.getByRole('option', { name: /Blue Bossa/ })
  const create = screen.getByRole('option', { name: 'New tune “blue”' })

  // Moving the pointer onto an option selects it.
  await search.fill('blue')
  await userEvent.hover(create)
  await expect.element(create).toHaveAttribute('aria-selected', 'true')

  // The matches close and open again with the pointer left where "New tune" comes back.
  await userEvent.keyboard('{Escape}')
  await search.fill('blue')
  // The browser tells the option under a still pointer (mouseenter) a moment after it appears: wait past that.
  await new Promise((resolve) => setTimeout(resolve, 300))
  await expect.element(first).toHaveAttribute('aria-selected', 'true')
  await expect.element(create).toHaveAttribute('aria-selected', 'false')
})
