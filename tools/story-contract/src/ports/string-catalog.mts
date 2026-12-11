/** The app's user-facing strings, so a step quoting text the app does not have is caught. */
export interface StringCatalog {
  /** Whether the app has the text, a translation with placeholders filled in included. */
  has(text: string): boolean;
}
