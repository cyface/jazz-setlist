import { afterEach, describe, expect, it } from 'vitest'
import { MAX_CANVAS_WIDTH, canvasWidth, renderPdf } from './pdf-render.js'
import { JPX_BOX, pdfBytes } from '../test/fixtures.js'

const urls = []
const pdfUrl = (pages, options) => {
  const url = URL.createObjectURL(new Blob([pdfBytes(pages, options)], { type: 'application/pdf' }))
  urls.push(url)
  return url
}
const container = (width = 300) => {
  const div = document.createElement('div')
  div.style.width = `${width}px`
  document.body.append(div)
  return div
}

afterEach(() => {
  urls.splice(0).forEach((url) => URL.revokeObjectURL(url))
  document.body.replaceChildren()
})

describe('renderPdf', () => {
  it('draws every page as a canvas as wide as the container in device pixels', async () => {
    const div = container(300)
    await expect(renderPdf(pdfUrl(3), div)).resolves.toBe(3)
    const canvases = [...div.querySelectorAll('canvas')]
    expect(canvases.map((c) => c.getAttribute('aria-label'))).toEqual(['Page 1 of 3', 'Page 2 of 3', 'Page 3 of 3'])
    const width = canvasWidth(300, window.devicePixelRatio)
    expect(canvases[0].width).toBe(width)
    expect(canvases[0].height).toBe(Math.floor((width * 792) / 612))
  })

  it("draws a scanned page stored as JPEG 2000 (decoded by PDF.js's WebAssembly decoder)", async () => {
    const div = container(300)
    await renderPdf(pdfUrl(1, { jpx: JPX_BOX }), div)
    const canvas = div.querySelector('canvas')
    // The box covers the middle of the page; its edge stays white.
    const pixel = (x, y) => [...canvas.getContext('2d').getImageData(x * canvas.width, y * canvas.height, 1, 1).data]
    expect(pixel(0.5, 0.5)).toEqual([0, 0, 0, 255])
    expect(pixel(0.02, 0.02)).toEqual([255, 255, 255, 255])
  })

  it('rejects a file that is not a PDF', async () => {
    const url = URL.createObjectURL(new Blob(['not a pdf']))
    urls.push(url)
    await expect(renderPdf(url, container())).rejects.toThrow()
  })

  it('stops when aborted', async () => {
    const controller = new AbortController()
    controller.abort()
    const div = container()
    await expect(renderPdf(pdfUrl(2), div, { signal: controller.signal })).rejects.toThrow()
    expect(div.querySelectorAll('canvas')).toHaveLength(0)
  })

  it('stops drawing when aborted while loading', async () => {
    const controller = new AbortController()
    const div = container()
    const drawing = renderPdf(pdfUrl(5), div, { signal: controller.signal })
    controller.abort()
    await expect(drawing).rejects.toThrow()
    expect(div.querySelectorAll('canvas').length).toBeLessThan(5)
  })
})

describe('canvasWidth', () => {
  it('is the CSS width times the pixel ratio, capped', () => {
    expect(canvasWidth(390, 3)).toBe(1170)
    expect(canvasWidth(1000, 3)).toBe(MAX_CANVAS_WIDTH)
  })
})
