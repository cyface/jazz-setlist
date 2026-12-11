/** Draws a PDF's pages as canvases with PDF.js. Only DocumentViewer loads this module, with import(), so PDF.js
    (and its worker) is fetched the first time a PDF is opened, not with the app. A PDF in an <iframe> is no
    use on iOS: it shows the first page only. */
import { GlobalWorkerOptions, getDocument } from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

GlobalWorkerOptions.workerSrc = workerUrl

/** Where PDF.js's data files are served (vite-pdfjs-assets.js). */
const DATA_URL = new URL(__PDFJS_ASSETS__, location.origin).href

/** Widest page bitmap drawn, in device pixels: each page is a canvas held in memory, and iOS gives a page little. */
export const MAX_CANVAS_WIDTH = 2048

/** Canvas width in device pixels for a page shown `cssWidth` CSS pixels wide. */
export const canvasWidth = (cssWidth, pixelRatio) => Math.min(Math.round(cssWidth * pixelRatio), MAX_CANVAS_WIDTH)

/** Renders every page of the PDF at `url` into `container`, one canvas per page, sized to its width. Resolves
    with the page count. `signal` aborting (the viewer closed) stops loading and drawing, and rejects. */
export async function renderPdf(url, container, { signal } = {}) {
  signal?.throwIfAborted()
  const task = getDocument({
    url,
    // Decoders for scanned pages (JBIG2, JPEG 2000), a CMYK profile, and fonts a PDF names but doesn't embed.
    wasmUrl: `${DATA_URL}wasm/`,
    iccUrl: `${DATA_URL}iccs/`,
    standardFontDataUrl: `${DATA_URL}standard_fonts/`,
  })
  const stop = () => task.destroy()
  signal?.addEventListener('abort', stop, { once: true })
  try {
    const pdf = await task.promise
    const width = canvasWidth(container.clientWidth || 360, window.devicePixelRatio || 1)
    for (let n = 1; n <= pdf.numPages; n++) {
      signal?.throwIfAborted()
      const page = await pdf.getPage(n)
      const viewport = page.getViewport({ scale: width / page.getViewport({ scale: 1 }).width })
      const canvas = document.createElement('canvas')
      canvas.width = Math.floor(viewport.width)
      canvas.height = Math.floor(viewport.height)
      canvas.setAttribute('role', 'img')
      canvas.setAttribute('aria-label', `Page ${n} of ${pdf.numPages}`)
      container.append(canvas)
      await page.render({ canvas, viewport }).promise
      page.cleanup()
    }
    return pdf.numPages
  } finally {
    signal?.removeEventListener('abort', stop)
    await task.destroy() // the canvases keep the pages; frees the document and its worker
  }
}
