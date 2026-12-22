import { foldForSearch } from "@app/btcmap/search"

/** Shorter searches match exactly: one typo in two or three letters matches almost anything. */
export const FUZZY_MIN_LENGTH = 4

/**
 * Whether `text` contains `query`, ignoring case and accents, allowing one typo once the
 * query is FUZZY_MIN_LENGTH letters or longer: one letter missing, extra, wrong, or two
 * neighbours swapped.
 */
export const fuzzyIncludes = (text: string, query: string): boolean => {
  const needle = foldForSearch(query)
  if (!needle) return true

  const haystack = foldForSearch(text)
  if (haystack.includes(needle)) return true
  if (needle.length < FUZZY_MIN_LENGTH) return false

  // Whether haystack[start, start + length) is at most one edit from the needle. Reads by
  // index so a search over a long history doesn't allocate a string per window.
  const isWithinOneEdit = (start: number, length: number): boolean => {
    let i = 0
    let j = 0
    let edited = false

    while (i < length && j < needle.length) {
      if (haystack[start + i] === needle[j]) {
        i += 1
        j += 1
      } else if (edited) {
        return false
      } else {
        edited = true
        if (length === needle.length) {
          const swapped =
            i + 1 < length &&
            haystack[start + i] === needle[j + 1] &&
            haystack[start + i + 1] === needle[j]
          i += swapped ? 2 : 1
          j += swapped ? 2 : 1
        } else if (length > needle.length) {
          i += 1
        } else {
          j += 1
        }
      }
    }

    const left = length - i + (needle.length - j)
    return edited ? left === 0 : left <= 1
  }

  for (let length = needle.length - 1; length <= needle.length + 1; length += 1) {
    for (let start = 0; start + length <= haystack.length; start += 1) {
      if (isWithinOneEdit(start, length)) return true
    }
  }
  return false
}
