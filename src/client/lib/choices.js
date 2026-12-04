import { ACCENTS, COUNT_INS, LABELS } from '../../shared/attributes.js'

/** Options for the ChoiceGroup radio buttons, shared by the tune form and preferences. */
export const FEEL_OPTIONS = [
  { value: 'swing', label: LABELS.feel.swing, icon: 'swing' },
  { value: 'straight', label: LABELS.feel.straight, icon: 'straight' },
  { value: 'bossa', label: LABELS.feel.bossa, icon: 'bossa' },
  { value: 'latin', label: LABELS.feel.latin, icon: 'latin' },
]
export const IMPLEMENT_OPTIONS = [
  { value: 'sticks', label: LABELS.drumImplement.sticks, icon: 'sticks' },
  { value: 'brushes', label: LABELS.drumImplement.brushes, icon: 'brushes' },
]
export const ENTRY_OPTIONS = [
  { value: 'top', label: 'From the top', icon: 'drum' },
  { value: 'later', label: 'Come in later', icon: 'drum-later' },
  { value: 'solo_intro', label: 'Solo intro', icon: 'drum-solo-intro' },
]
/** The metronome's accent, on the tune form and as a default in preferences. */
export const ACCENT_OPTIONS = ACCENTS.map((value) => ({ value, label: LABELS.accent[value] }))
export const COUNT_IN_OPTIONS = COUNT_INS.map((value) => ({ value, label: value }))
export const THEME_OPTIONS = [
  { value: 'system', label: 'Match system', icon: 'auto' },
  { value: 'dark', label: 'Dark', icon: 'moon' },
  { value: 'light', label: 'Light', icon: 'sun' },
]
