import { useSelfCustodialDisabled } from '@app/screens/account-migration/hooks/use-self-custodial-disabled';
import { renderHook } from '@testing-library/react-native';

let mockFeatureFlags = {
  nonCustodialEnabled: true,
  remoteConfigReady: true,
  isNonCustodialFlagSettled: true,
};

jest.mock('@app/config/feature-flags-context', () => ({
  ...jest.requireActual('@app/config/feature-flags-context'),
  useFeatureFlags: () => mockFeatureFlags,
}));

const isDisabled = async (): Promise<boolean> =>
  (await renderHook(() => useSelfCustodialDisabled())).result.current;

describe('useSelfCustodialDisabled', () => {
  it('is not disabled before the remote config has loaded', async () => {
    mockFeatureFlags = {
      nonCustodialEnabled: false,
      remoteConfigReady: false,
      isNonCustodialFlagSettled: false,
    };

    expect(await isDisabled()).toBe(false);
  });

  it('is not disabled once the console turns self-custodial on', async () => {
    mockFeatureFlags = {
      nonCustodialEnabled: true,
      remoteConfigReady: true,
      isNonCustodialFlagSettled: true,
    };

    expect(await isDisabled()).toBe(false);
  });

  it('is disabled once the console turns self-custodial off', async () => {
    mockFeatureFlags = {
      nonCustodialEnabled: false,
      remoteConfigReady: true,
      isNonCustodialFlagSettled: true,
    };

    expect(await isDisabled()).toBe(true);
  });

  it('stays disabled while only the shipped default turns self-custodial on', async () => {
    mockFeatureFlags = {
      nonCustodialEnabled: true,
      remoteConfigReady: true,
      isNonCustodialFlagSettled: false,
    };

    expect(await isDisabled()).toBe(true);
  });

  it('follows the flags when they change between renders', async () => {
    mockFeatureFlags = {
      nonCustodialEnabled: true,
      remoteConfigReady: false,
      isNonCustodialFlagSettled: false,
    };
    const { result, rerender } = await renderHook(() => useSelfCustodialDisabled());
    expect(result.current).toBe(false);

    mockFeatureFlags = {
      nonCustodialEnabled: false,
      remoteConfigReady: true,
      isNonCustodialFlagSettled: true,
    };
    await rerender({});

    expect(result.current).toBe(true);
  });
});
