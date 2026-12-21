import {
  defaultRemoteConfig,
  FeatureFlagContextProvider,
  useRemoteConfig,
} from '@app/config/feature-flags-context';
import { act, render, waitFor } from '@testing-library/react-native';
import type React from 'react';
import { Text } from 'react-native';

/** What Firebase holds before this launch's fetch: the previous fetch's activated values. */
const mockActivatedBooleans: { current: Record<string, boolean> } = { current: {} };
/** What this launch's fetch brings down. */
const mockRemoteBooleans: { current: Record<string, boolean> } = { current: {} };
const mockFetch: { isDone: boolean; isFailing: boolean; gate: Promise<void> | null } = {
  isDone: false,
  isFailing: false,
  gate: null,
};

/** RNTL 14's render settles before it returns, which would let the fetch land first:
 *  a test that reads the config before the fetch holds it back, and lets it go. */
const holdFetch = async () => {
  let release: () => void = () => {};
  mockFetch.gate = new Promise((resolve) => {
    release = resolve;
  });
  return async () => {
    await act(async () => release());
  };
};
/** Where Firebase says each value comes from: "static" until the shipped defaults have
 *  been applied, which happens asynchronously after the first read can run. */
const mockSource = { current: 'remote' };

jest.mock('@react-native-firebase/remote-config', () =>
  jest.requireActual('@mocks/firebase-modular').fromNamespaced('getRemoteConfig', {
    __esModule: true,
    default: () => ({
      defaultConfig: {},
      settings: {},
      getValue: (key: string) => ({
        getSource: () => mockSource.current,
        asString: () => '',
        asBoolean: () =>
          (mockFetch.isDone ? mockRemoteBooleans.current : mockActivatedBooleans.current)[key] ??
          false,
        asNumber: () => 0,
      }),
      ensureInitialized: jest.fn().mockResolvedValue(undefined),
      fetchAndActivate: jest.fn(async () => {
        if (mockFetch.gate) await mockFetch.gate;
        if (mockFetch.isFailing) throw new Error('offline');
        mockFetch.isDone = true;
        return true;
      }),
    }),
  }),
);

jest.mock('@app/graphql/level-context', () => ({
  useLevel: () => ({ currentLevel: 'ZERO' }),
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

const FLAG_KEY = 'custodialTwoFactorEnforcementEnabled';
/** A boolean the fetch flips from its activated value, to know the fetch landed. */
const SENTINEL_KEY = 'btcMapPlacesEnabled';

const FlagProbe: React.FC = () => {
  const { custodialTwoFactorEnforcementEnabled, btcMapPlacesEnabled } = useRemoteConfig();
  return (
    <>
      <Text testID="flag">{String(custodialTwoFactorEnforcementEnabled)}</Text>
      <Text testID="sentinel">{String(btcMapPlacesEnabled)}</Text>
    </>
  );
};

const renderProbe = () =>
  render(
    <FeatureFlagContextProvider>
      <FlagProbe />
    </FeatureFlagContextProvider>,
  );

const flagShown = (view: Awaited<ReturnType<typeof render>>): string =>
  view.getByTestId('flag').props.children;

const whenFetched = (view: Awaited<ReturnType<typeof render>>) =>
  waitFor(() => {
    expect(view.getByTestId('sentinel').props.children).toBe('false');
  });

const renderWithRemoteFlag = async (value: boolean): Promise<string> => {
  mockRemoteBooleans.current = { [FLAG_KEY]: value, [SENTINEL_KEY]: false };
  const view = await renderProbe();
  await whenFetched(view);
  return flagShown(view);
};

describe('custodialTwoFactorEnforcementEnabled remote config', () => {
  beforeEach(() => {
    mockFetch.isDone = false;
    mockFetch.isFailing = false;
    mockFetch.gate = null;
    mockSource.current = 'remote';
    mockActivatedBooleans.current = { [SENTINEL_KEY]: true };
  });

  /** Offline, the fetch fails, but by then the shipped defaults have been applied and
   *  what the device activated on an earlier launch can be read: the session runs on
   *  that, not on the shipped defaults the first read fell back to. */
  it('reads the activated values after a fetch that fails, once Firebase holds them', async () => {
    mockSource.current = 'static';
    mockFetch.isFailing = true;
    mockActivatedBooleans.current = { [FLAG_KEY]: true, [SENTINEL_KEY]: true };
    const releaseFetch = await holdFetch();

    const view = await renderProbe();
    expect(flagShown(view)).toBe(String(defaultRemoteConfig.custodialTwoFactorEnforcementEnabled));

    mockSource.current = 'remote';
    await releaseFetch();
    await waitFor(() => {
      expect(flagShown(view)).toBe('true');
    });
  });

  /** Before the shipped defaults have been applied, Firebase holds an empty static
   *  value for every key: reading that as the flag's value would switch the map off
   *  and zero every number for the whole session on an offline launch. */
  it('reads the shipped defaults while Firebase holds only static values', async () => {
    mockSource.current = 'static';
    mockActivatedBooleans.current = { [FLAG_KEY]: true, [SENTINEL_KEY]: false };
    mockRemoteBooleans.current = { [FLAG_KEY]: true, [SENTINEL_KEY]: false };
    const releaseFetch = await holdFetch();

    const view = await renderProbe();

    expect(flagShown(view)).toBe(String(defaultRemoteConfig.custodialTwoFactorEnforcementEnabled));
    expect(view.getByTestId('sentinel').props.children).toBe(
      String(defaultRemoteConfig.btcMapPlacesEnabled),
    );

    mockSource.current = 'remote';
    await releaseFetch();
    await whenFetched(view);
    expect(flagShown(view)).toBe('true');
  });

  it('ships switched off', () => {
    expect(defaultRemoteConfig.custodialTwoFactorEnforcementEnabled).toBe(false);
  });

  it('follows the console when it is switched on', async () => {
    expect(await renderWithRemoteFlag(true)).toBe('true');
  });

  it('stays off when the console leaves it off', async () => {
    expect(await renderWithRemoteFlag(false)).toBe('false');
  });

  it('applies the value Firebase already activated from the first render, before the fetch lands', async () => {
    mockActivatedBooleans.current = { [FLAG_KEY]: true, [SENTINEL_KEY]: true };
    mockRemoteBooleans.current = { [FLAG_KEY]: true, [SENTINEL_KEY]: false };
    const releaseFetch = await holdFetch();

    const view = await renderProbe();

    expect(flagShown(view)).toBe('true');
    expect(view.getByTestId('sentinel').props.children).toBe('true');
    await releaseFetch();
    await whenFetched(view);
    expect(flagShown(view)).toBe('true');
  });

  it('lets the fetch replace the activated value', async () => {
    mockActivatedBooleans.current = { [FLAG_KEY]: true, [SENTINEL_KEY]: true };
    mockRemoteBooleans.current = { [FLAG_KEY]: false, [SENTINEL_KEY]: false };
    const releaseFetch = await holdFetch();

    const view = await renderProbe();

    expect(flagShown(view)).toBe('true');
    await releaseFetch();
    await whenFetched(view);
    expect(flagShown(view)).toBe('false');
  });
});
