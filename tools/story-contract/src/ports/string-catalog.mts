/** The app's user-facing strings, so a step quoting text the app does not have is caught. */
export interface StringCatalog {
  /** Whether the app has the text, a translation with placeholders filled in included. */
  has(text: string): boolean;
  /** Every string it has, in order, each once; empty for a catalog that checks nothing. */
  strings(): readonly string[];
}
