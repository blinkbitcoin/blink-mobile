/**
 * Text search shared across features. The map's place search folds names with
 * foldForSearch and matches substrings only; transaction history also forgives one typo
 * with fuzzyIncludes.
 */

/**
 * Fold a name down to what someone typing at speed on a phone will actually
 * produce: case and accents dropped, so "cafe" finds "Café Olé" — place names come
 * from OpenStreetMap and payment notes from anyone, in whatever script and diacritics
 * they were written, while the keyboard is whatever the user happens to have.
 *
 * Only the marks are stripped, never the letters carrying them, so scripts with
 * no decomposition (Cyrillic, Thai, CJK) are left exactly as typed rather than
 * mangled into something that matches nothing.
 */
export const foldForSearch = (text: string): string =>
  text
    .normalize('NFD')
    // The combining diacritical marks block, i.e. the accents NFD just split off.
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

/** Shorter searches match exactly: one typo in two or three letters matches almost anything. */
export const FUZZY_MIN_LENGTH = 4;

/**
 * Whether `text` contains `query`, ignoring case and accents, allowing one typo once the
 * query is FUZZY_MIN_LENGTH letters or longer: one letter missing, extra, wrong, or two
 * neighbours swapped.
 */
export const fuzzyIncludes = (text: string, query: string): boolean => {
  const needle = foldForSearch(query);
  if (!needle) return true;

  const haystack = foldForSearch(text);
  if (haystack.includes(needle)) return true;
  if (needle.length < FUZZY_MIN_LENGTH) return false;

  // Whether haystack[start, start + length) is at most one edit from the needle. Reads by
  // index so a search over a long history doesn't allocate a string per window.
  const isWithinOneEdit = (start: number, length: number): boolean => {
    let i = 0;
    let j = 0;
    let edited = false;

    while (i < length && j < needle.length) {
      if (haystack[start + i] === needle[j]) {
        i += 1;
        j += 1;
      } else if (edited) {
        return false;
      } else {
        edited = true;
        if (length === needle.length) {
          const swapped =
            i + 1 < length &&
            haystack[start + i] === needle[j + 1] &&
            haystack[start + i + 1] === needle[j];
          i += swapped ? 2 : 1;
          j += swapped ? 2 : 1;
        } else if (length > needle.length) {
          i += 1;
        } else {
          j += 1;
        }
      }
    }

    const left = length - i + (needle.length - j);
    return edited ? left === 0 : left <= 1;
  };

  for (let length = needle.length - 1; length <= needle.length + 1; length += 1) {
    for (let start = 0; start + length <= haystack.length; start += 1) {
      if (isWithinOneEdit(start, length)) return true;
    }
  }
  return false;
};
