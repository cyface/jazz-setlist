import { z } from 'zod'
import { ACCENTS, BEAT_UNITS, COUNT_INS, DOCUMENT_TYPES, DRUM_IMPLEMENTS, DRUMS_ENTRIES, FEELS, TIME_SIGNATURES, TRADE_BARS } from './attributes.js'

const instrument = z.string().trim().toLowerCase().min(1).max(30)

const optionalText = (max) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((v) => v || null)

const arrangementTempo = z.number().int().min(20).max(400)

export const soloEntrySchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('solo'), instrument }),
  z.object({
    type: z.literal('trade'),
    instruments: z.array(instrument).min(2).max(6),
    bars: z.literal(TRADE_BARS),
  }),
  z.object({ type: z.literal('over_head'), instrument }),
])

export const arrangementInputSchema = z
  .object({
    title: z.string().trim().min(1).max(200),
    composer: optionalText(200),
    musicalKey: optionalText(20),
    tempo: arrangementTempo,
    beatsPerBar: z.number().int().min(1).max(12),
    beatUnit: z.literal(BEAT_UNITS).default(4),
    feel: z.enum(FEELS),
    drumImplement: z.enum(DRUM_IMPLEMENTS),
    drumsEntry: z.enum(DRUMS_ENTRIES),
    drumsEntryNote: optionalText(200),
    // Defaulted so a client from before these existed can still save.
    accent: z.enum(ACCENTS).default('one'),
    countIn: z.enum(COUNT_INS).default(COUNT_INS[0]),
    soloOrder: z.array(soloEntrySchema).max(30),
    notes: optionalText(5000),
  })
  .transform((a) => (a.drumsEntry === 'top' ? { ...a, drumsEntryNote: null } : a))

/** A document's type: sent with the upload, and changed with PUT /api/arrangements/:id/documents/:documentId. */
export const documentTypeSchema = z.enum(DOCUMENT_TYPES)
export const documentUpdateSchema = z.object({ type: documentTypeSchema })

export const setlistInputSchema = z.object({
  name: z.string().trim().min(1).max(200),
  venue: optionalText(200),
  showDate: z.iso
    .date()
    .nullish()
    .or(z.literal(''))
    .transform((v) => v || null),
  notes: optionalText(5000),
})

export const setlistArchiveSchema = z.object({ archived: z.boolean() })

export const MAX_SETLIST_ITEMS = 200

export const setlistItemsSchema = z.object({
  items: z
    .array(
      z.discriminatedUnion('kind', [
        z.object({ kind: z.literal('tune'), arrangementId: z.string().min(1) }),
        z.object({ kind: z.literal('break'), label: optionalText(100) }),
      ]),
    )
    .max(MAX_SETLIST_ITEMS),
})

/** Appends one tune to the end of a setlist (POST /api/setlists/:id/items). */
export const setlistAddTuneSchema = z.object({ arrangementId: z.string().min(1) })

/** Per-user preferences (PUT /api/me/preferences). */
export const preferencesSchema = z.object({
  hideDefaults: z.boolean(),
  // Optional so a client cached from before the setting existed can still save.
  sound: z.boolean().default(true),
  defaults: z.object({
    feel: z.enum(FEELS),
    drumImplement: z.enum(DRUM_IMPLEMENTS),
    drumsEntry: z.enum(DRUMS_ENTRIES),
    timeSignature: z.enum(TIME_SIGNATURES),
    accent: z.enum(ACCENTS).default('one'),
  }),
})

/** A tempo nudged on the metronome (PUT /api/arrangements/:id/tempo). */
export const tempoSchema = z.object({ tempo: arrangementTempo })
