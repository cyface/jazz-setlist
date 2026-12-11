import { THEME_BOOT_SCRIPT } from '../shared/theme.js'

/** Content-Security-Policy headers: a second line of defense should anything ever inject script (a rendering bug,
    a dependency, a document). */

let themeHash
/** 'sha256-…' of the theme script the shell inlines, the one inline script allowed. Worked out from the script
    itself, so it can't drift from it. */
export async function themeScriptHash() {
  themeHash ??= crypto.subtle.digest('SHA-256', new TextEncoder().encode(THEME_BOOT_SCRIPT)).then((digest) => {
    const bytes = String.fromCharCode(...new Uint8Array(digest))
    return `'sha256-${btoa(bytes)}'`
  })
  return themeHash
}

const policy = (directives) =>
  Object.entries(directives)
    .map(([name, sources]) => [name, ...sources].join(' '))
    .join('; ')

/** The app's page. `dev`: Vite's dev server injects component styles as <style> elements. */
export async function shellPolicy({ dev = false } = {}) {
  return policy({
    'default-src': ["'self'"],
    'script-src': ["'self'", await themeScriptHash()],
    // Production styles are all in app.css; Svelte sets style properties through the CSSOM, which CSP allows.
    'style-src': dev ? ["'self'", "'unsafe-inline'"] : ["'self'"],
    // PDF.js may load a PDF's fonts from data: URLs.
    'font-src': ["'self'", 'data:'],
    'img-src': ["'self'", 'data:', 'blob:'],
    // Same-origin fetches only; in dev, 'self' also covers Vite's HMR websocket.
    'connect-src': ["'self'"],
    // The service worker and PDF.js's worker.
    'worker-src': ["'self'"],
    'manifest-src': ["'self'"],
    'object-src': ["'none'"],
    'base-uri': ["'none'"],
    'form-action': ["'self'"],
    'frame-ancestors': ["'none'"],
  })
}

/** API responses: JSON is never a page, so nothing in one may load or run. */
export const API_POLICY = policy({ 'default-src': ["'none'"], 'frame-ancestors': ["'none'"] })

/** A document file opened on its own (images and PDFs show in the browser; nothing else does): the browser may
    show it, and nothing in it runs. */
export const FILE_POLICY = policy({
  'default-src': ["'none'"],
  'img-src': ["'self'"],
  // The browser's own image and PDF viewers style the page they make.
  'style-src': ["'unsafe-inline'"],
  'object-src': ["'self'"],
  'frame-ancestors': ["'none'"],
})
