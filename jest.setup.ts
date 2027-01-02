(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// In CI, suppress noisy, non-actionable deprecation warnings emitted during
// tests by third-party internals, so CI logs stay readable:
// - "InteractionManager has been deprecated": @react-navigation/* internals and
//   app/screens/transaction-history/transaction-history-screen.tsx
// - "SafeAreaView has been deprecated": react-native-country-picker-modal
// Locally the warnings are left intact so developers still see the deprecations.
// See https://github.com/blinkbitcoin/blink-mobile/issues/3813
const isCI = Boolean(process.env.CI) && process.env.CI !== 'false';

if (isCI) {
  const SUPPRESSED_WARNINGS = [
    /InteractionManager has been deprecated/,
    /SafeAreaView has been deprecated/,
  ];
  // biome-ignore lint/suspicious/noConsole: test setup wraps console.warn to filter known deprecation noise and forwards the rest
  const originalWarn = console.warn.bind(console);
  console.warn = (...args) => {
    const message = typeof args[0] === 'string' ? args[0] : '';
    if (SUPPRESSED_WARNINGS.some((re) => re.test(message))) return;
    originalWarn(...args);
  };
}

// gesture-handler 3's Jest setup mocks only its legacy Pressable
// (components/Pressable, exported as LegacyPressable). The public `Pressable` is
// v3/components/Pressable, built on a native button that fireEvent.press cannot
// reach, so it gets the same treatment: React Native's Pressable, same props.
// Remove once gesture-handler's own jest-setup mocks this path.
jest.mock('react-native-gesture-handler/src/v3/components/Pressable', () => ({
  __esModule: true,
  default: jest.requireActual('react-native').Pressable,
}));
jest.mock('react-native-gesture-handler/lib/module/v3/components/Pressable', () => ({
  __esModule: true,
  default: jest.requireActual('react-native').Pressable,
}));

// Apollo Client 4's MockLink answers each mocked operation after a random 20-50ms by
// default (realisticDelay), where Apollo Client 3 answered at once. Specs that read
// rendered data without waiting would race it, and differently on every run, so mocked
// responses arrive immediately unless a mock sets its own `delay`.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { MockLink } = require('@apollo/client/testing');
MockLink.defaultOptions = { delay: 0 };

// Reanimated's web `useScrollOffset` warns on every `<BottomSheet>` mount in Jest
// because `react-test-renderer` has no DOM/native scroll node to attach to `animatedRef`.
// Returning a plain shared value keeps scroll offset hooks silent without disabling
// Reanimated's strict logger for real render-time shared-value bugs.
jest.mock('react-native-reanimated', () => {
  const actual = jest.requireActual('react-native-reanimated');
  return {
    __esModule: true,
    ...actual,
    useScrollViewOffset: () => actual.useSharedValue(0),
    useScrollOffset: () => actual.useSharedValue(0),
  };
});

// `requestIdleCallback` is installed by React Native's InitializeCore at runtime,
// which the jest preset does not run, so the global is missing here. Scheduling
// straight away is the honest stand-in: a test has no frames to yield to, and
// the alternative is production code carrying a guard for a global that always
// exists on device.
if (typeof global.requestIdleCallback !== 'function') {
  global.requestIdleCallback = (callback) =>
    // Node's setTimeout returns a Timeout object, the DOM's a number; the handle only
    // ever comes back to cancelIdleCallback below.
    setTimeout(
      () => callback({ didTimeout: false, timeRemaining: () => 0 }),
      0,
    ) as unknown as number;
  global.cancelIdleCallback = (handle) => clearTimeout(handle);
}
