// Text the app composes from two of its strings, such as a Settings row's "Language: Español"
// (`${LL.common.language()}: ${value}`) or a fee tier's "Priority ~ 10m": no one string has
// it, so a step finds it by its fixed head (textStartsWith) and its value (textMatches),
// each checked against the app's strings. Text the app has whole is found as it is.
import {
  type Selector,
  text,
  textMatches,
  textStartsWith,
} from '../../tools/story-contract/src/dsl/index.mts';
import { i18nStringCatalog } from '../../tools/story-contract/src/testing/index.mts';
import en from './app-strings.mts';

/** How the app joins a label to its value. */
const SEPARATORS = [': ', ' ~ '];

const catalog = i18nStringCatalog(en);

const literal = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The selectors that find the text: the text itself, or its head and its value. */
export const composedText = (label: string): readonly Selector[] => {
  const separator = SEPARATORS.find((item) => label.indexOf(item) > 0);
  if (catalog.has(label) || separator === undefined) return [text(label)];
  const at = label.indexOf(separator) + separator.length;
  return [textStartsWith(label.slice(0, at)), textMatches(`.*${literal(label.slice(at))}`)];
};
