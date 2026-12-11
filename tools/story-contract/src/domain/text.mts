const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });

export const toBytes = (text: string): Uint8Array => encoder.encode(text);

export const toText = (bytes: Uint8Array): string => decoder.decode(bytes);

export const sameBytes = (a: Uint8Array, b: Uint8Array): boolean =>
  a.length === b.length && a.every((byte, index) => byte === b[index]);

/** Text as a regular expression that matches it literally. */
export const escapeRegex = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Why the text is no regular expression, or null when it is one. */
export const regexError = (pattern: string): string | null => {
  try {
    void new RegExp(pattern);
    return null;
  } catch (error) {
    return (error as Error).message;
  }
};

/** Lowercase ASCII words joined by dashes: the form a tag value or a group id takes. */
export const slugify = (text: string): string =>
  text
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

/** Drops the blank lines at either end, keeping the ones inside. */
export const trimBlankLines = (lines: readonly string[]): string[] => {
  const first = lines.findIndex((line) => line.trim() !== '');
  const last = lines.findLastIndex((line) => line.trim() !== '');
  return first === -1 ? [] : lines.slice(first, last + 1);
};

/** The named groups of the pattern's match, or null; for patterns whose groups always take part. */
export const namedGroups = <Name extends string>(
  pattern: RegExp,
  text: string,
): Readonly<Record<Name, string>> | null =>
  (pattern.exec(text)?.groups as Record<Name, string> | undefined) ?? null;

export const sameStrings = (a: readonly string[], b: readonly string[]): boolean =>
  a.length === b.length && a.every((item, index) => item === b[index]);

/** Indented lines for an error message, at most `max` of them, then how many were left out. */
export const listLines = (lines: readonly string[], max = 20): string => {
  const more = lines.length > max ? [`… and ${lines.length - max} more`] : [];
  return [...lines.slice(0, max), ...more].map((line) => `  ${line}`).join('\n');
};
