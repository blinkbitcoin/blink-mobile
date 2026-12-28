/**
 * `iosPasswordManagerEnabled` decides whether an iPhone offers the password manager for a
 * wallet's backup phrase. Off is the known-good behaviour, the button hidden as it always
 * was, so the shipped default must stay off, and the remote value must reach the context for
 * the console toggle to mean anything. Tested against the real provider, not a copy of it.
 */

import {
  defaultRemoteConfig,
  FeatureFlagContextProvider,
  useRemoteConfig,
} from '@app/config/feature-flags-context';
import { render, waitFor } from '@testing-library/react-native';
import type React from 'react';
import { Text } from 'react-native';

const mockRemoteBooleans: { current: Record<string, boolean> } = { current: {} };

jest.mock('@react-native-firebase/remote-config', () =>
  jest.requireActual('@mocks/firebase-modular').fromNamespaced('getRemoteConfig', {
    __esModule: true,
    default: () => ({
      defaultConfig: {},
      settings: {},
      getValue: (key: string) => ({
        getSource: () => 'remote',
        asString: () => '',
        asBoolean: () => mockRemoteBooleans.current[key] ?? false,
        asNumber: () => 0,
      }),
      ensureInitialized: jest.fn().mockResolvedValue(undefined),
      fetchAndActivate: jest.fn().mockResolvedValue(true),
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

const FLAG_KEY = 'iosPasswordManagerEnabled';
/** A boolean whose remote value differs from its default, to know the fetch landed. */
const SENTINEL_KEY = 'btcMapPlacesEnabled';

const FlagProbe: React.FC = () => {
  const { iosPasswordManagerEnabled, btcMapPlacesEnabled } = useRemoteConfig();
  return (
    <>
      <Text testID="flag">{String(iosPasswordManagerEnabled)}</Text>
      <Text testID="sentinel">{String(btcMapPlacesEnabled)}</Text>
    </>
  );
};

/**
 * The provider starts from the defaults, so the flag reads false before anything was
 * fetched. Waiting for the sentinel to flip proves the remote values committed; only
 * then does the flag's value say what the fetch made of it.
 */
const renderWithRemoteFlag = async (value: boolean): Promise<string> => {
  mockRemoteBooleans.current = { [FLAG_KEY]: value, [SENTINEL_KEY]: false };
  const view = await render(
    <FeatureFlagContextProvider>
      <FlagProbe />
    </FeatureFlagContextProvider>,
  );
  await waitFor(() => {
    expect(view.getByTestId('sentinel').props.children).toBe('false');
  });
  return view.getByTestId('flag').props.children;
};

describe('iosPasswordManagerEnabled remote config', () => {
  it('ships switched off', () => {
    expect(defaultRemoteConfig.iosPasswordManagerEnabled).toBe(false);
  });

  it('follows the console when it is switched on', async () => {
    expect(await renderWithRemoteFlag(true)).toBe('true');
  });

  it('stays off when the console leaves it off', async () => {
    expect(await renderWithRemoteFlag(false)).toBe('false');
  });
});
