/** Test data shaped like the API's responses. */

let n = 0
export const tune = (title, extra = {}) => ({
  id: `a-${title.toLowerCase().replace(/\W+/g, '-')}`,
  title,
  composer: null,
  musicalKey: null,
  tempo: 120,
  beatsPerBar: 4,
  beatUnit: 4,
  feel: 'swing',
  drumImplement: 'sticks',
  drumsEntry: 'top',
  drumsEntryNote: null,
  accent: 'one',
  countIn: '1-2-3-4',
  soloOrder: [],
  notes: null,
  documents: [],
  ...extra,
})

export const document = (arrangementId, name, extra = {}) => ({
  id: `d-${name.toLowerCase().replace(/\W+/g, '-')}`,
  arrangementId,
  type: 'lead_sheet',
  name,
  contentType: 'image/png',
  size: 48 * 1024,
  createdAt: '2026-11-21T10:00:00Z',
  ...extra,
})

export const tuneItem = (arrangement) => ({ id: `i${++n}`, kind: 'tune', label: null, arrangement })
export const breakItem = (label = null) => ({ id: `i${++n}`, kind: 'break', label, arrangement: null })

export const setlist = (items, extra = {}) => ({
  id: 's1',
  name: 'Winter Gig',
  showDate: '2026-12-05',
  venue: 'The Blue Room',
  notes: null,
  archivedAt: null,
  updatedAt: '2026-11-14T10:00:00Z',
  items,
  ...extra,
})

export const BLUE_BOSSA = tune('Blue Bossa', { tempo: 150, feel: 'bossa' })
export const SO_WHAT = tune('So What', { tempo: 136 })
export const AUTUMN_LEAVES = tune('Autumn Leaves', { tempo: 160 })
export const SUNNY = tune('Sunny', { tempo: 112 })

/** A 200×100 JPEG 2000 codestream (opj_compress): white with a black box from (20,20) to (180,80). */
export const JPX_BOX = Uint8Array.from(atob('/0//UQApAAAAAADIAAAAZAAAAAAAAAAAAAAAyAAAAGQAAAAAAAAAAAABBwEB/1IADAAAAAEABQQEAAH/XAATQEBISFBISFBISFBISFBISFD/ZAAlAAFDcmVhdGVkIGJ5IE9wZW5KUEVHIHZlcnNpb24gMi41LjT/kAAKAAAAAAJRAAH/k9+BAA4j1guouTEsHWkovzk+IeM+KmLlllZrdgI9uqM0Q4eHz8BGfgKw+0NACfzYx5nWymLW2c2pm+XlNiAo97DQiHUtuv4I62NWjKS+PtCxoT8pQgjdsAXDBQUhksJfz8BqfgXw+0UAGHBBni5dATrc5GrjQwRkFAMUMUEy5irT7ZkbEQiwNR2ZDgDpyoERpKyCvTLe+Ai6Q32FHfBT1CP4FJJFQogol1qzzcx2/0x4fxX6P9S5aLzxiT/XRcUmmZ0SKnI/x9phPwPoPqGAH7hc/AGPyvf7kLIChQXvGB0JetExgQcpIc3/elsX8nxd4HNlnA88HzC7fbwdCkUfoykGtem9ig6ytiGzBc9/JuDCxJ/cedB36SB8gzuowyVAOxCIyS9VWPyF4hswGEf9mkwUdJYVc1VVfbnwGMSiGmo+s6wyqHjcFGiaiA4I67R3zqBDSYvPwL5+BzD7RcCkU2Np/w3zrHPxe1yufxoJrko0XbmjACGEZwErTd+vsqCcQEli0ygbMYzmCqi7P6YP6eAr38wh2u8v5K5eRcMu64V3jb0JYvDAAAYR/bCn+iRbxnjS8JSts4hhw190dEVxbw9gu99116PFMHke6DgSS+uuX6+jnf8mRxhH1lu/5/AP/gI5/AV/gJ4ftB/2g4DPJeKnyS6mgT2JkKn+IsPEv8x+HUQ3/0UC1Kh/v6i1v8+MoTv3OIABCmmmCXQPcRpkWNN0C7a2hNqzT+G5ed+ZDBvSksR9GH/O+pnpXk+vxJS+k6123//Z'), (c) => c.charCodeAt(0))

/** A valid PDF with `pages` US-letter pages, as bytes: blank, or with `jpx` (a JPEG 2000 codestream, 200×100) drawn
    over the whole of the first page, the way a scanned lead sheet is stored. */
export function pdfBytes(pages = 1, { jpx } = {}) {
  const enc = new TextEncoder()
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>']
  const kids = Array.from({ length: pages }, (_, i) => `${i + 3} 0 R`).join(' ')
  objects.push(`<< /Type /Pages /Kids [${kids}] /Count ${pages} >>`)
  const image = pages + 3 // object numbers after the pages: the image, then its content stream
  for (let i = 0; i < pages; i++) {
    objects.push(
      jpx && i === 0
        ? `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /XObject << /Im1 ${image} 0 R >> >> /Contents ${image + 1} 0 R >>`
        : '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] >>',
    )
  }
  const draw = 'q 612 0 0 792 0 0 cm /Im1 Do Q'
  if (jpx) {
    objects.push([`<< /Type /XObject /Subtype /Image /Width 200 /Height 100 /Filter /JPXDecode /Length ${jpx.length} >>\nstream\n`, jpx, '\nendstream'])
    objects.push(`<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`)
  }
  const parts = [enc.encode('%PDF-1.4\n')]
  let length = parts[0].length
  const add = (part) => {
    const bytes = typeof part === 'string' ? enc.encode(part) : part
    parts.push(bytes)
    length += bytes.length
  }
  const offsets = objects.map((body, i) => {
    const at = length
    add(`${i + 1} 0 obj\n`)
    for (const part of [body].flat()) add(part)
    add('\nendobj\n')
    return at
  })
  const xref = length
  add(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`)
  add(offsets.map((at) => `${String(at).padStart(10, '0')} 00000 n \n`).join(''))
  add(`trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`)
  const out = new Uint8Array(length)
  let at = 0
  for (const part of parts) {
    out.set(part, at)
    at += part.length
  }
  return out
}
