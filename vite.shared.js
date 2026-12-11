import pkg from './package.json' with { type: 'json' }
import { PDFJS_ASSETS, pdfjsAssets } from './vite-pdfjs-assets.js'

export const sharedConfig = {
  define: { __APP_VERSION__: JSON.stringify(pkg.version), __PDFJS_ASSETS__: JSON.stringify(PDFJS_ASSETS) },
  oxc: { jsx: { runtime: 'automatic', importSource: 'hono/jsx' } },
}

/** PDF.js's data files, for the browser (vite.config.js's client environment, Vitest's browser tests). */
export { pdfjsAssets }
