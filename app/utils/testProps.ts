/**
 * The test ID alone. It is not an accessibility label: screen readers would read it out
 * ("home-settings-button"), and `accessible` would fold a container's children into one
 * element they cannot reach. Elements take their label from their visible text; a
 * control without text needs its own translated `accessibilityLabel`.
 */
export const testProps = (testID: string) => ({ testID });

/**
 * For an element whose test ID is its translated, user-visible text (a button title, an
 * input's placeholder): that text is also its accessibility label.
 */
export const labelledTestProps = (label: string) => ({
  testID: label,
  accessible: true,
  accessibilityLabel: label,
});
