import { readFileSync, readdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'

/** PDF.js fetches some data files at run time, only when a PDF needs them: WebAssembly image decoders (JBIG2 and
    JPEG 2000, the usual formats of scanned pages; the colour-profile decoder), a CMYK colour profile, and fonts for
    PDFs that name a standard font without embedding it. Without them those pages draw blank or in the wrong font.
    This plugin serves them at /assets/pdfjs-<version>/ (from node_modules in dev, emitted by a build). The version
    in the path keeps them in step with the PDF.js that asks for them; lib/pdf-render.js points PDF.js there.
    Not precached: they are needed only with a PDF, which needs the network anyway. */

const require = createRequire(import.meta.url)
const root = path.dirname(require.resolve('pdfjs-dist/package.json'))
const { version } = require('pdfjs-dist/package.json')

export const PDFJS_ASSETS = `/assets/pdfjs-${version}/`

// quickjs-eval (PDF scripting) and the no-WebAssembly fallbacks are left out: the app never runs PDF scripts, and
// every browser it supports has WebAssembly.
const FILES = {
  wasm: (name) => ['jbig2.wasm', 'openjpeg.wasm', 'qcms_bg.wasm'].includes(name),
  iccs: (name) => name.endsWith('.icc'),
  standard_fonts: (name) => /\.(pfb|ttf)$/.test(name),
}

/** Every file served, as `<dir>/<name>`. */
export const pdfjsAssetFiles = () =>
  Object.entries(FILES).flatMap(([dir, keep]) =>
    readdirSync(path.join(root, dir))
      .filter(keep)
      .map((name) => `${dir}/${name}`),
  )

const TYPES = { '.wasm': 'application/wasm', '.icc': 'application/vnd.iccprofile', '.ttf': 'font/ttf', '.pfb': 'application/x-font-type1' }

export function pdfjsAssets() {
  return {
    name: 'pdfjs-assets',
    configureServer(server) {
      const files = new Set(pdfjsAssetFiles())
      server.middlewares.use((req, res, next) => {
        const pathname = req.url?.split('?')[0] ?? ''
        if (!pathname.startsWith(PDFJS_ASSETS)) return next()
        const file = pathname.slice(PDFJS_ASSETS.length)
        if (!files.has(file)) return next()
        res.setHeader('content-type', TYPES[path.extname(file)] ?? 'application/octet-stream')
        res.end(readFileSync(path.join(root, file)))
      })
    },
    generateBundle() {
      for (const file of pdfjsAssetFiles()) {
        this.emitFile({ type: 'asset', fileName: `${PDFJS_ASSETS.slice(1)}${file}`, source: readFileSync(path.join(root, file)) })
      }
    },
  }
}
