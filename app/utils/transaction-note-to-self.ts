import { TRANSACTION_NOTE_TO_SELF_MAX_LENGTH } from '@app/types/transaction-note-to-self';

/** Control characters, line breaks included, become spaces so a pasted note to self stays one line. */
// biome-ignore lint/suspicious/noControlCharactersInRegex: control characters are what this replaces
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f-\u009f]/g;

/**
 * An emoji and everything joined to it: skin tones, the emoji variation selector, keycaps,
 * flag tags and ZWJ sequences. Symbols that are text by default (©, ™, ↔) stay unless they
 * carry the emoji variation selector; stray selectors and tags go. The backend strips the
 * same.
 */
const EMOJI =
  /(?:\p{Emoji_Presentation}|(?=[\u{1f000}-\u{1ffff}])\p{Extended_Pictographic}|\p{Extended_Pictographic}(?=[\ufe0f\u200d])|[#*0-9](?=\ufe0f?\u20e3))(?:\p{Emoji_Modifier}|[\ufe0f\u20e3]|[\u{e0020}-\u{e007f}])*(?:\u200d(?:\p{Emoji_Presentation}|\p{Extended_Pictographic})(?:\p{Emoji_Modifier}|\ufe0f)*)*|[\ufe0f\u20e3\u{e0020}-\u{e007f}]/gu;

/** Zero-width and bidirectional marks: invisible, and able to make a note to self read reversed. */
const INVISIBLE_CHARACTERS = /[\u200b-\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff]/g;

/**
 * The note to self as it is stored: normalised, one line, without emoji or invisible
 * characters, trimmed and at most 140 characters. It is what the user typed, cleaned, never escaped:
 * escaping belongs to whatever writes it out (the CSV export).
 */
export const sanitizeTransactionNoteToSelf = (raw: string): string =>
  Array.from(
    raw
      .normalize('NFC')
      .replace(EMOJI, '')
      .replace(INVISIBLE_CHARACTERS, '')
      .replace(CONTROL_CHARACTERS, ' ')
      .replace(/ {2,}/g, ' ')
      .trim(),
  )
    .slice(0, TRANSACTION_NOTE_TO_SELF_MAX_LENGTH)
    .join('')
    .trim();
