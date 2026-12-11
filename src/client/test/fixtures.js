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

/** A valid PDF with `pages` blank US-letter pages, as bytes. */
export function pdfBytes(pages = 1) {
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>']
  const kids = Array.from({ length: pages }, (_, i) => `${i + 3} 0 R`).join(' ')
  objects.push(`<< /Type /Pages /Kids [${kids}] /Count ${pages} >>`)
  for (let i = 0; i < pages; i++) objects.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] >>')
  let out = '%PDF-1.4\n'
  const offsets = objects.map((body, i) => {
    const at = out.length
    out += `${i + 1} 0 obj\n${body}\nendobj\n`
    return at
  })
  const xref = out.length
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
  out += offsets.map((at) => `${String(at).padStart(10, '0')} 00000 n \n`).join('')
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`
  return new TextEncoder().encode(out)
}
