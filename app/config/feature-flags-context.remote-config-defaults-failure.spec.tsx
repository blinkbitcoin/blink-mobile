import { FeatureFlagContextProvider, useFeatureFlags } from '@app/config/feature-flags-context';
import { getRemoteConfig } from '@react-native-firebase/remote-config';
import { act, render } from '@testing-library/react-native';
import type React from 'react';
import { Text } from 'react-native';

import { flushEffects } from '../../__tests__/helpers/flush-effects';

/** One instance with its own state: the provider applies the shipped defaults when the
 *  module loads, before anything in this file has run. */
jest.mock('@react-native-firebase/remote-config', () =>
  jest.requireActual('@mocks/firebase-modular').fromNamespaced(
    'getRemoteConfig',
    (() => {
      /** Our provider waits for the shipped defaults through `ensureInitialized`, asked
       *  afresh each time it waits; every wait pending here fails together, as main's one
       *  setDefaults promise did. */
      const defaults = { waiting: [] as ((error: Error) => void)[] };
      const instance = {
        defaultConfig: {},
        settings: {},
        ensureInitialized: () =>
          new Promise<void>((_resolve, reject) => {
            defaults.waiting.push(reject);
          }),
        fetchTimeMillis: -1,
        getValue: () => ({
          getSource: () => 'static',
          asString: () => '',
          asBoolean: () => false,
          asNumber: () => 0,
        }),
        fetchAndActivate: async () => true,
        failDefaults: (error: Error) => {
          for (const reject of defaults.waiting.splice(0)) reject(error);
        },
      };
      return { __esModule: true, default: () => instance };
    })(),
  ),
);

jest.mock('@app/graphql/level-context', () => ({
  useLevel: () => ({ currentLevel: 'NonAuth' }),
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

const mockLogError = jest.fn();
jest.mock('@app/utils/log-error', () => ({
  logError: (...args: unknown[]) => mockLogError(...args),
}));

const FlagsProbe: React.FC = () => {
  const { nonCustodialEnabled } = useFeatureFlags();
  return <Text testID="enabled">{String(nonCustodialEnabled)}</Text>;
};

const failShippedDefaults = (error: Error) =>
  (getRemoteConfig() as unknown as { failDefaults: (error: Error) => void }).failDefaults(error);

describe('remote config when the shipped defaults fail to apply', () => {
  it('reports the failure and still shows the app on the shipped defaults', async () => {
    const view = await render(
      <FeatureFlagContextProvider>
        <FlagsProbe />
      </FeatureFlagContextProvider>,
    );
    await flushEffects();

    await act(async () => failShippedDefaults(new Error('defaults failed')));
    await flushEffects();

    expect(mockLogError).toHaveBeenCalledWith(
      expect.objectContaining({ context: { stage: 'setDefaults' } }),
    );
    expect(view.getByTestId('enabled').props.children).toBe('true');
  });
});
