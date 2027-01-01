import {
  defaultFeeRatesConfig,
  defaultRemoteConfig,
  defaultTwoFactorConsoleThresholds,
  defaultTwoFactorThresholds,
  FeatureFlagContextProvider,
  useFeatureFlags,
  useRemoteConfig,
} from '@app/config/feature-flags-context';
import { logSelfCustodialRolloutExposed } from '@app/self-custodial/analytics';
import { logError } from '@app/utils/log-error';
import { getRemoteConfig } from '@react-native-firebase/remote-config';
import { act, render, screen } from '@testing-library/react-native';
import { useEffect } from 'react';
import { Text } from 'react-native';

type RemoteValue = string | number | boolean;

jest.mock('@react-native-firebase/remote-config', () =>
  jest.requireActual('@mocks/firebase-modular').fromNamespaced(
    'getRemoteConfig',
    (() => {
      const values: Record<string, RemoteValue> = {};
      const instance = {
        values,
        // Assigned by the app; settings start at the SDK's defaults (12 h interval, 60 s timeout).
        defaultConfig: {} as Record<string, RemoteValue>,
        settings: { minimumFetchIntervalMillis: 43_200_000, fetchTimeoutMillis: 60_000 },
        fetchAndActivate: jest.fn(),
        ensureInitialized: jest.fn().mockResolvedValue(undefined),
        getValue: jest.fn((key: string) => {
          const value = values[key];
          return {
            // Firebase reads a key it holds nothing for as an empty static value.
            getSource: () => (value === undefined ? 'static' : 'remote'),
            asString: () => (value === undefined ? '' : String(value)),
            asBoolean: () => value === true || value === 'true',
            asNumber: () => (value === undefined ? 0 : Number(value)),
          };
        }),
      };
      return { __esModule: true, default: () => instance };
    })(),
  ),
);

let mockCurrentLevel = 'ONE';
jest.mock('@app/graphql/level-context', () => ({
  useLevel: () => ({ currentLevel: mockCurrentLevel }),
}));

let mockBlinkInstanceId = 'Main';
jest.mock('@app/hooks/use-app-config', () => ({
  useAppConfig: () => ({ appConfig: { blinkInstance: { id: mockBlinkInstanceId } } }),
}));

let mockHasCustodialAccount = false;
jest.mock('@app/hooks/use-has-custodial-account', () => ({
  useHasCustodialAccount: () => mockHasCustodialAccount,
}));

jest.mock('@app/self-custodial/analytics', () => ({
  logSelfCustodialRolloutExposed: jest.fn(),
}));

jest.mock('@app/utils/log-error', () => ({
  logError: jest.fn(),
}));

type MockRemoteConfig = {
  values: Record<string, RemoteValue>;
  defaultConfig: Record<string, RemoteValue>;
  settings: { minimumFetchIntervalMillis: number; fetchTimeoutMillis: number };
  fetchAndActivate: jest.Mock;
};

const remote = getRemoteConfig() as unknown as MockRemoteConfig;

// Assigned once, at import.
const registeredDefaults = remote.defaultConfig;
const registeredSettings = remote.settings;

const flagsProbe: { flags?: ReturnType<typeof useFeatureFlags> } = {};
const configProbe: { config?: ReturnType<typeof useRemoteConfig> } = {};

const Probe = () => {
  const flags = useFeatureFlags();
  const config = useRemoteConfig();
  useEffect(() => {
    flagsProbe.flags = flags;
    configProbe.config = config;
  });
  return <Text>child rendered</Text>;
};

const flushFetch = async () => {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
};

const setRemoteValues = (values: Record<string, RemoteValue>) => {
  for (const key of Object.keys(remote.values)) delete remote.values[key];
  Object.assign(remote.values, values);
};

describe('FeatureFlagContextProvider', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockCurrentLevel = 'ONE';
    mockBlinkInstanceId = 'Main';
    mockHasCustodialAccount = false;
    flagsProbe.flags = undefined;
    configProbe.config = undefined;
    setRemoteValues({});
    remote.fetchAndActivate.mockResolvedValue(true);
  });

  describe('module setup', () => {
    it('registers the defaults with list and object values serialized to JSON', () => {
      expect(registeredDefaults).toEqual({
        ...defaultRemoteConfig,
        replaceCardDeliveryConfig: JSON.stringify(defaultRemoteConfig.replaceCardDeliveryConfig),
        custodialFirstSignupBlockedCountries: JSON.stringify(
          defaultRemoteConfig.custodialFirstSignupBlockedCountries,
        ),
        selfCustodialDollarBalanceBlockedCountries: JSON.stringify(['HK']),
        selfCustodialTransferBlockedCountries: JSON.stringify(
          defaultRemoteConfig.selfCustodialTransferBlockedCountries,
        ),
        selfCustodialCreationBlockedCountries: JSON.stringify(
          defaultRemoteConfig.selfCustodialCreationBlockedCountries,
        ),
        offboardOnlyCountries: JSON.stringify(defaultRemoteConfig.offboardOnlyCountries),
        custodialTwoFactorThresholds: JSON.stringify(defaultTwoFactorConsoleThresholds),
        feeRatesConfig: JSON.stringify(defaultFeeRatesConfig),
      });
    });

    // A device that never reaches Firebase must not show the unavailable Buy and sell button
    it('ships buyAndSellEnabled switched off', () => {
      expect(defaultRemoteConfig.buyAndSellEnabled).toBe(false);
    });

    it('fetches without a minimum interval, giving up after ten seconds', () => {
      expect(registeredSettings).toEqual({
        minimumFetchIntervalMillis: 0,
        fetchTimeoutMillis: 10_000,
      });
    });
  });

  describe('hooks outside the provider', () => {
    it('answer the defaults', async () => {
      await render(<Probe />);

      expect(flagsProbe.flags).toEqual({
        deviceAccountEnabled: false,
        nonCustodialEnabled: false,
        stableBalanceEnabled: false,
        remoteConfigReady: false,
        isNonCustodialFlagSettled: false,
      });
      expect(configProbe.config).toEqual(defaultRemoteConfig);
    });
  });

  describe('before the fetch settles', () => {
    it('renders nothing for a signed-out user', async () => {
      mockCurrentLevel = 'NonAuth';
      remote.fetchAndActivate.mockReturnValue(new Promise(() => {}));

      await render(
        <FeatureFlagContextProvider>
          <Probe />
        </FeatureFlagContextProvider>,
      );

      expect(screen.queryByText('child rendered')).toBeNull();
      expect(logSelfCustodialRolloutExposed).not.toHaveBeenCalled();
    });

    it('renders the children with the defaults for a signed-in user', async () => {
      remote.fetchAndActivate.mockReturnValue(new Promise(() => {}));

      await render(
        <FeatureFlagContextProvider>
          <Probe />
        </FeatureFlagContextProvider>,
      );

      expect(screen.getByText('child rendered')).toBeTruthy();
      expect(flagsProbe.flags?.remoteConfigReady).toBe(false);
      // Read from Firebase at the first render: a key it holds nothing for reads as its default.
      expect(configProbe.config).toEqual(defaultRemoteConfig);
      expect(logSelfCustodialRolloutExposed).not.toHaveBeenCalled();
    });
  });

  describe('after a successful fetch', () => {
    it('exposes every remote value read from remote config', async () => {
      setRemoteValues({
        deviceAccountEnabledRestAuth: true,
        balanceLimitToTriggerUpgradeModal: 5000,
        feedbackEmailAddress: 'fb@example.com',
        supportEmailAddress: 'help@example.com',
        upgradeModalCooldownDays: 3,
        upgradeModalShowAtSessionNumber: 4,
        feeReimbursementMemo: 'refund',
        successIconDuration: 1000,
        appLockGracePeriodSeconds: 30,
        cardTermsAndConditionsUrl: 'https://t.example',
        cardPrivacyPolicyUrl: 'https://p.example',
        cardCardholderAgreementUrl: 'https://a.example',
        cardESignConsentUrl: 'https://e.example',
        cardIssuerPrivacyPolicyUrl: 'https://i.example',
        cardSubscriptionPriceUsd: 99,
        cardReplacementFeeUsd: 5,
        cardUsdTransactionFeePercent: 1.5,
        cloudBundleStaleAfterMs: 86400000,
        cardForeignTransactionFeePercent: 2.5,
        cardFeeScheduleEffectiveDate: '2026-09-15',
        replaceCardDeliveryConfig: JSON.stringify({
          courier: { minDays: 2, maxDays: 5, priceUsd: 100 },
        }),
        sparkCompatibleWalletsUrl: 'https://spark.example',
        cardInvestmentDepositBtcWalletId: 'btc-wallet-1',
        inactivityFeeEnabled: true,
        backupNudgeBannerThreshold: 1000,
        backupNudgeModalThreshold: 10000,
        backupNudgeModalCooldownMs: 3600000,
        nonCustodialEnabled: true,
        stableBalanceEnabled: true,
        btcMapPlacesEnabled: false,
        buyAndSellEnabled: true,
        autoConvertMaxAttempts: 5,
        autoConvertPollMaxAttempts: 10,
        autoConvertPollIntervalMs: 250,
        autoConvertAmountMatchToleranceBps: 100,
        custodialFirstSignupBlockedCountries: JSON.stringify(['us', 'Ca']),
        selfCustodialDollarBalanceBlockedCountries: JSON.stringify(['sg']),
        selfCustodialTransferBlockedCountries: JSON.stringify(['DE']),
        selfCustodialCreationBlockedCountries: JSON.stringify(['RU']),
        offboardOnlyCountries: JSON.stringify([]),
        selfCustodialDepositClaimLeewayVbyte: 7,
        migrationReceiveDelayedNoticeMs: 90000,
        migrationDelayedRedirectEnabled: true,
        feeRatesConfig: JSON.stringify({ transferBps: 25, lightningSendBps: 10 }),
        incomingTransactionSplashMinSats: 250,
      });

      await render(
        <FeatureFlagContextProvider>
          <Probe />
        </FeatureFlagContextProvider>,
      );
      await flushFetch();

      expect(configProbe.config).toEqual({
        deviceAccountEnabledRestAuth: true,
        balanceLimitToTriggerUpgradeModal: 5000,
        feedbackEmailAddress: 'fb@example.com',
        supportEmailAddress: 'help@example.com',
        upgradeModalCooldownDays: 3,
        upgradeModalShowAtSessionNumber: 4,
        feeReimbursementMemo: 'refund',
        successIconDuration: 1000,
        appLockGracePeriodSeconds: 30,
        cardTermsAndConditionsUrl: 'https://t.example',
        cardPrivacyPolicyUrl: 'https://p.example',
        cardCardholderAgreementUrl: 'https://a.example',
        cardESignConsentUrl: 'https://e.example',
        cardIssuerPrivacyPolicyUrl: 'https://i.example',
        cardSubscriptionPriceUsd: 99,
        cardReplacementFeeUsd: 5,
        cardUsdTransactionFeePercent: 1.5,
        cloudBundleStaleAfterMs: 86400000,
        cardForeignTransactionFeePercent: 2.5,
        cardFeeScheduleEffectiveDate: '2026-09-15',
        replaceCardDeliveryConfig: {
          courier: { minDays: 2, maxDays: 5, priceUsd: 100 },
        },
        sparkCompatibleWalletsUrl: 'https://spark.example',
        cardInvestmentDepositBtcWalletId: 'btc-wallet-1',
        inactivityFeeEnabled: true,
        backupNudgeBannerThreshold: 1000,
        backupNudgeModalThreshold: 10000,
        backupNudgeModalCooldownMs: 3600000,
        nonCustodialEnabled: true,
        stableBalanceEnabled: true,
        btcMapPlacesEnabled: false,
        buyAndSellEnabled: true,
        autoConvertMaxAttempts: 5,
        autoConvertPollMaxAttempts: 10,
        autoConvertPollIntervalMs: 250,
        autoConvertAmountMatchToleranceBps: 100,
        custodialFirstSignupBlockedCountries: ['US', 'CA'],
        selfCustodialDollarBalanceBlockedCountries: ['SG'],
        selfCustodialTransferBlockedCountries: ['DE'],
        selfCustodialCreationBlockedCountries: ['RU'],
        offboardOnlyCountries: [],
        persistentBulletinsEnabled: false,
        custodialTwoFactorEnforcementEnabled: false,
        custodialTwoFactorThresholds: defaultTwoFactorThresholds,
        selfCustodialDepositClaimLeewayVbyte: 7,
        migrationReceiveDelayedNoticeMs: 90000,
        migrationDelayedRedirectEnabled: true,
        feeRatesConfig: {
          ...defaultFeeRatesConfig,
          transferBps: 25,
          lightningSendBps: 10,
        },
        incomingTransactionSplashMinSats: 250,
      });
      expect(flagsProbe.flags).toEqual({
        deviceAccountEnabled: true,
        nonCustodialEnabled: true,
        stableBalanceEnabled: true,
        remoteConfigReady: true,
        isNonCustodialFlagSettled: true,
      });
      expect(logError).not.toHaveBeenCalled();
    });

    it('keeps the default modal cooldown when the remote one is not positive', async () => {
      setRemoteValues({ backupNudgeModalCooldownMs: 0 });

      await render(
        <FeatureFlagContextProvider>
          <Probe />
        </FeatureFlagContextProvider>,
      );
      await flushFetch();

      expect(configProbe.config?.backupNudgeModalCooldownMs).toBe(24 * 60 * 60 * 1000);
    });

    it('falls back to the list, object and number defaults when remote values are unset', async () => {
      await render(
        <FeatureFlagContextProvider>
          <Probe />
        </FeatureFlagContextProvider>,
      );
      await flushFetch();

      const config = configProbe.config;
      expect(config?.replaceCardDeliveryConfig).toEqual(
        defaultRemoteConfig.replaceCardDeliveryConfig,
      );
      expect(config?.custodialFirstSignupBlockedCountries).toBe(
        defaultRemoteConfig.custodialFirstSignupBlockedCountries,
      );
      expect(config?.offboardOnlyCountries).toBe(defaultRemoteConfig.offboardOnlyCountries);
      expect(config?.migrationReceiveDelayedNoticeMs).toBe(60_000);
      expect(config?.feeRatesConfig).toBe(defaultFeeRatesConfig);
      // a key Firebase holds nothing for reads as its shipped default, not as 0
      expect(config?.balanceLimitToTriggerUpgradeModal).toBe(
        defaultRemoteConfig.balanceLimitToTriggerUpgradeModal,
      );
    });

    it('enables stable balance only together with non-custodial', async () => {
      setRemoteValues({ nonCustodialEnabled: false, stableBalanceEnabled: true });

      await render(
        <FeatureFlagContextProvider>
          <Probe />
        </FeatureFlagContextProvider>,
      );
      await flushFetch();

      expect(flagsProbe.flags?.stableBalanceEnabled).toBe(false);
      expect(configProbe.config?.stableBalanceEnabled).toBe(true);
    });

    it('enables device accounts on the Local instance even when remote config disables them', async () => {
      mockBlinkInstanceId = 'Local';

      await render(
        <FeatureFlagContextProvider>
          <Probe />
        </FeatureFlagContextProvider>,
      );
      await flushFetch();

      expect(configProbe.config?.deviceAccountEnabledRestAuth).toBe(false);
      expect(flagsProbe.flags?.deviceAccountEnabled).toBe(true);
    });

    it('renders the children for a signed-out user once ready', async () => {
      mockCurrentLevel = 'NonAuth';

      await render(
        <FeatureFlagContextProvider>
          <Probe />
        </FeatureFlagContextProvider>,
      );
      await flushFetch();

      expect(screen.getByText('child rendered')).toBeTruthy();
    });
  });

  describe('when the fetch fails', () => {
    it('logs the error, keeps the defaults and still becomes ready', async () => {
      const error = new Error('network down');
      remote.fetchAndActivate.mockRejectedValue(error);
      mockCurrentLevel = 'NonAuth';

      await render(
        <FeatureFlagContextProvider>
          <Probe />
        </FeatureFlagContextProvider>,
      );
      await flushFetch();

      expect(logError).toHaveBeenCalledWith({
        scope: 'remote-config',
        error,
        context: { stage: 'fetchAndActivate' },
        dedupKey: 'remote-config-fetch',
      });
      expect(screen.getByText('child rendered')).toBeTruthy();
      // Read from Firebase at the first render: a key it holds nothing for reads as its default.
      expect(configProbe.config).toEqual(defaultRemoteConfig);
      expect(flagsProbe.flags?.remoteConfigReady).toBe(true);
    });
  });

  describe('rollout exposure logging', () => {
    it('logs the rollout exposure once the config is ready', async () => {
      setRemoteValues({ nonCustodialEnabled: true, stableBalanceEnabled: true });
      mockHasCustodialAccount = true;

      await render(
        <FeatureFlagContextProvider>
          <Probe />
        </FeatureFlagContextProvider>,
      );
      await flushFetch();

      expect(logSelfCustodialRolloutExposed).toHaveBeenCalledTimes(1);
      expect(logSelfCustodialRolloutExposed).toHaveBeenCalledWith({
        nonCustodialEnabled: true,
        stableBalanceEnabled: true,
        hasCustodialAccount: true,
      });
    });

    it('does not log again when its inputs change later', async () => {
      const { rerender } = await render(
        <FeatureFlagContextProvider>
          <Probe />
        </FeatureFlagContextProvider>,
      );
      await flushFetch();
      expect(logSelfCustodialRolloutExposed).toHaveBeenCalledTimes(1);

      mockHasCustodialAccount = true;
      rerender(
        <FeatureFlagContextProvider>
          <Probe />
        </FeatureFlagContextProvider>,
      );

      expect(logSelfCustodialRolloutExposed).toHaveBeenCalledTimes(1);
    });
  });
});
