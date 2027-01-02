import { FeatureFlagContextProvider, useFeatureFlags } from '@app/config/feature-flags-context';
import { getRemoteConfig } from '@react-native-firebase/remote-config';
import { act, render } from '@testing-library/react-native';
import type React from 'react';
import { Text } from 'react-native';

import { flushEffects } from '../../__tests__/helpers/flush-effects';

const mockFetchAndActivate = jest.fn(async () => {
  throw new Error('offline');
});
const mockLevel = { current: 'ZERO' };

/** One instance with its own state: the provider applies the shipped defaults when the
 *  module loads, before anything in this file has run. */
/** Our provider assigns the shipped defaults to `defaultConfig` when the module loads and
 *  waits for them to land natively through `ensureInitialized`, asked afresh each time it
 *  waits; every wait pending here answers together, as main's one setDefaults promise did. */
jest.mock('@react-native-firebase/remote-config', () =>
  jest.requireActual('@mocks/firebase-modular').fromNamespaced(
    'getRemoteConfig',
    (() => {
      const defaults = { haveLanded: false, waiting: [] as (() => void)[] };
      const earlierFetch = { isKnown: false };
      const instance = {
        defaultConfig: {},
        settings: {},
        ensureInitialized: () =>
          defaults.haveLanded
            ? Promise.resolve()
            : new Promise<void>((resolve) => {
                defaults.waiting.push(resolve);
              }),
        get fetchTimeMillis() {
          return defaults.haveLanded || earlierFetch.isKnown ? 1 : -1;
        },
        getValue: () => ({
          getSource: () => (defaults.haveLanded || earlierFetch.isKnown ? 'remote' : 'static'),
          asString: () => '',
          asBoolean: () => true,
          asNumber: () => 0,
        }),
        fetchAndActivate: () => mockFetchAndActivate(),
        landDefaults: () => {
          defaults.haveLanded = true;
          for (const resolve of defaults.waiting.splice(0)) resolve();
        },
        revealEarlierFetch: (isKnown: boolean) => {
          earlierFetch.isKnown = isKnown;
        },
      };
      return { __esModule: true, default: () => instance };
    })(),
  ),
);

jest.mock('@app/graphql/level-context', () => ({
  useLevel: () => ({ currentLevel: mockLevel.current }),
}));

jest.mock('@app/hooks/use-app-config', () => ({
  useAppConfig: () => ({ appConfig: { blinkInstance: { id: 'Main' } } }),
}));

jest.mock('@app/hooks/use-has-custodial-account', () => ({
  useHasCustodialAccount: () => false,
}));

jest.mock('@app/self-custodial/analytics', () => ({
  logSelfCustodialRolloutExposed: jest.fn(),
}));

jest.mock('@app/utils/log-error', () => ({
  logError: jest.fn(),
}));

const FlagsProbe: React.FC = () => {
  const { isNonCustodialFlagSettled } = useFeatureFlags();
  return <Text testID="settled">{String(isNonCustodialFlagSettled)}</Text>;
};

type MockInstance = {
  landDefaults: () => void;
  revealEarlierFetch: (isKnown: boolean) => void;
};

const landShippedDefaults = () => (getRemoteConfig() as unknown as MockInstance).landDefaults();

const revealEarlierFetch = (isKnown: boolean) =>
  (getRemoteConfig() as unknown as MockInstance).revealEarlierFetch(isKnown);

const renderProbe = async () =>
  render(
    <FeatureFlagContextProvider>
      <FlagsProbe />
    </FeatureFlagContextProvider>,
  );

describe('remote config fetch retry before the shipped defaults land', () => {
  beforeEach(() => {
    mockFetchAndActivate.mockClear();
    mockLevel.current = 'ZERO';
    revealEarlierFetch(false);
    jest.useFakeTimers({ doNotFake: ['setImmediate', 'nextTick'] });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('shows the app once the wait for them runs out', async () => {
    mockLevel.current = 'NonAuth';

    const view = await renderProbe();
    await flushEffects();
    expect(view.queryByTestId('settled')).toBeNull();

    await act(() => jest.advanceTimersByTime(1_000));
    await flushEffects();

    expect(view.getByTestId('settled').props.children).toBe('false');
  });

  it('reads an earlier fetch that shows up after the wait ran out instead of asking', async () => {
    const view = await renderProbe();
    await flushEffects();
    await act(() => jest.advanceTimersByTime(1_000));
    await flushEffects();
    expect(view.getByTestId('settled').props.children).toBe('false');

    revealEarlierFetch(true);
    await act(() => jest.advanceTimersByTime(2_000));
    await flushEffects();

    expect(mockFetchAndActivate).toHaveBeenCalledTimes(1);
    expect(view.getByTestId('settled').props.children).toBe('true');
  });

  it('waits for them to tell whether the console already answered on an earlier launch', async () => {
    const view = await renderProbe();
    await flushEffects();
    expect(mockFetchAndActivate).toHaveBeenCalledTimes(1);

    landShippedDefaults();
    await flushEffects();
    expect(view.getByTestId('settled').props.children).toBe('true');

    await act(() => jest.advanceTimersByTime(60_000));
    await flushEffects();
    expect(mockFetchAndActivate).toHaveBeenCalledTimes(1);
  });
});
