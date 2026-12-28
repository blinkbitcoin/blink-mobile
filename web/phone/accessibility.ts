// The phone a story runs on has no screen reader on. react-native-web says one always is, and
// gives a field the page's own focus where a phone only moves the reader's: half a second after
// a screen opens, what is typed would go to another field.

const nothing = (..._told: unknown[]): void => {};
const off = async (): Promise<boolean> => false;

/** React Native's AccessibilityInfo as such a phone answers it. */
export const withoutScreenReader = <Info extends object>(web: Info) => ({
  ...web,
  isScreenReaderEnabled: off,
  isAccessibilityServiceEnabled: off,
  sendAccessibilityEvent: nothing,
  setAccessibilityFocus: nothing,
});
