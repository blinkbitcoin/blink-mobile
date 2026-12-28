/**
 * The virtual phone's screen, in the units an app lays out in: an iPhone 14's 390 by 844, and
 * within the 360 to 430 an Android phone is wide. React Native's own Jest setup says 750 by
 * 1334 with every font doubled, which no phone is: the app's map opens a zoom level closer on
 * it, and anything else that asks how wide the screen is decides for a tablet.
 */
export const SCREEN = { width: 390, height: 844 };

const metrics = { ...SCREEN, scale: 3, fontScale: 1 };

/** What the phone tells React Native about its screen when the app starts. */
export const deviceInfo = {
  getConstants: () => ({ Dimensions: { window: metrics, screen: metrics } }),
};
