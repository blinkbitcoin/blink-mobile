import type { StringCatalog } from '../ports/string-catalog.mts';

/*
 * The app's strings from a translation tree, such as the default export of a typesafe-i18n
 * locale (`app/i18n/en/index.ts`): every string leaf, at any depth. A text the app shows
 * with its placeholders filled in (`{count}`, `{name: string}`, `{{one|many}}`) matches the
 * translation it came from. Case is ignored, since a label may be shown in capitals.
 */

/** Every string leaf of a nested object, depth first, in key order. */
export const stringsOf = (tree: unknown): string[] => {
  if (typeof tree === 'string') return [tree];
  if (typeof tree !== 'object' || tree === null) return [];
  return Object.values(tree).flatMap(stringsOf);
};

const PLACEHOLDER = /\{\{[^}]*\}\}|\{[^}]*\}/;
const SPECIAL = /[.*+?^${}()|[\]\\]/g;

const templatePattern = (template: string): RegExp =>
  new RegExp(
    `^${template
      .split(new RegExp(PLACEHOLDER, 'g'))
      .map((part) => part.replace(SPECIAL, '\\$&'))
      .join('.+')}$`,
    'is',
  );

export const i18nStringCatalog = (tree: unknown): StringCatalog => {
  const strings = stringsOf(tree);
  const exact = new Set(strings.map((value) => value.toLowerCase()));
  const templates = strings.filter((value) => PLACEHOLDER.test(value)).map(templatePattern);
  const unique = [...new Set(strings)];
  return {
    has: (text) => exact.has(text.toLowerCase()) || templates.some((pattern) => pattern.test(text)),
    matches: (pattern) => unique.some((value) => pattern.test(value)),
    strings: () => unique,
  };
};

/** A catalog that has every text, for a consumer that does not check its strings. */
export const openStringCatalog = (): StringCatalog => ({
  has: () => true,
  matches: () => true,
  strings: () => [],
});
