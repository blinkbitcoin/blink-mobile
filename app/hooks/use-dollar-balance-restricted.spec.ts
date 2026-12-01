import { AccountType } from '@app/types/wallet';
import { renderHook } from '@testing-library/react-native';

const mockUseDeviceLocation = jest.fn();
const mockUseRemoteConfig = jest.fn();
let mockRemoteConfigReady = true;
const mockUseActiveWallet = jest.fn();
const mockUseIpCountryLookup = jest.fn();
const mockUseCustodialRestrictionsQuery = jest.fn();
let mockIsAuthed = true;

jest.mock('@app/utils/ip-country-lookup');

jest.mock('@app/hooks/use-device-location', () => ({
  __esModule: true,
  ...jest.requireActual('@app/hooks/use-device-location'),
  default: () => mockUseDeviceLocation(),
  useIpCountryLookup: (enabled: boolean) => mockUseIpCountryLookup(enabled),
}));

let mockIsAnonMode = false;
jest.mock('@app/self-custodial/hooks/use-self-custodial-account-mode', () => ({
  useSelfCustodialAccountMode: () => ({ isAnonMode: mockIsAnonMode }),
}));

jest.mock('@app/config/feature-flags-context', () => ({
  useRemoteConfig: () => mockUseRemoteConfig(),
  useFeatureFlags: () => ({ remoteConfigReady: mockRemoteConfigReady }),
}));

jest.mock('@app/hooks/use-active-wallet', () => ({
  useActiveWallet: () => mockUseActiveWallet(),
}));
jest.mock('@app/hooks/use-account-registry', () => ({
  useAccountRegistry: () => ({ loading: false }),
}));

jest.mock('@app/graphql/is-authed-context', () => ({
  useIsAuthed: () => mockIsAuthed,
}));

jest.mock('@app/graphql/generated', () => ({
  ...jest.requireActual('@app/graphql/generated'),
  useCustodialRestrictionsQuery: (options: unknown) => mockUseCustodialRestrictionsQuery(options),
}));

import {
  useDollarBalanceGate,
  useDollarBalanceGated,
  useDollarBalanceRestricted,
  useDollarBalanceRestriction,
} from '@app/hooks/use-dollar-balance-restricted';

const remoteConfig = {
  selfCustodialTransferBlockedCountries: [],
  selfCustodialDollarBalanceBlockedCountries: ['FR'],
};

/** A disabled lookup reports settled, so only the tests that hold on it pass false. */
const setIpLookup = (countryCode: string | undefined, isSettled = true): void => {
  mockUseIpCountryLookup.mockReturnValue({ countryCode, isSettled });
};

/** The server's answer, which is what a custodial account is judged by. */
const serverAnswers = (dollarBalance: boolean, loading = false): void => {
  mockUseCustodialRestrictionsQuery.mockReturnValue({
    data: { custodialRestrictions: { dollarBalance, transfer: false } },
    loading,
  });
};

/** No answer at all: an unreachable server, or a session with no account to ask about. */
const serverSilent = (loading = false): void => {
  mockUseCustodialRestrictionsQuery.mockReturnValue({ data: undefined, loading });
};

const setup = (accountType: AccountType): void => {
  jest.clearAllMocks();
  mockRemoteConfigReady = true;
  mockIsAnonMode = false;
  mockIsAuthed = true;
  mockUseDeviceLocation.mockReturnValue({ countryCode: undefined, source: undefined });
  mockUseRemoteConfig.mockReturnValue(remoteConfig);
  mockUseActiveWallet.mockReturnValue({ accountType });
  setIpLookup(undefined);
  serverAnswers(false);
};

const read = async () => (await renderHook(() => useDollarBalanceRestricted())).result.current;

const readRestriction = async (accountTypeOverride?: AccountType) =>
  (await renderHook(() => useDollarBalanceRestriction(accountTypeOverride))).result.current;

describe('useDollarBalanceRestricted', () => {
  describe('custodial', () => {
    beforeEach(() => setup(AccountType.Custodial));

    it('is restricted when the server blocks the dollar balance', async () => {
      serverAnswers(true);
      expect(await read()).toBe(true);
    });

    it('is not restricted when the server clears it', async () => {
      serverAnswers(false);
      expect(await read()).toBe(false);
    });

    it('ignores the device country, which the server resolves for itself', async () => {
      // The server picks phone or IP by account level, so the client never chooses.
      mockUseDeviceLocation.mockReturnValue({ countryCode: 'FR' });
      serverAnswers(false);
      expect(await read()).toBe(false);
    });

    it('is restricted when the server gave no answer', async () => {
      // No region determined, no gated feature — UnknownRegionPolicy = FAIL_CLOSED.
      serverSilent();
      expect(await read()).toBe(true);
    });

    it('is not restricted without an account to ask about', async () => {
      mockIsAuthed = false;
      serverSilent();
      expect(await read()).toBe(false);
    });
  });

  describe('self-custodial', () => {
    beforeEach(() => setup(AccountType.SelfCustodial));

    it('is restricted in a stable-token-blocked country', async () => {
      mockUseDeviceLocation.mockReturnValue({ countryCode: 'FR' });
      expect(await read()).toBe(true);
    });

    it('is case-insensitive on the device country', async () => {
      mockUseDeviceLocation.mockReturnValue({ countryCode: 'fr' });
      expect(await read()).toBe(true);
    });

    it('is not restricted in a country its own list does not carry', async () => {
      mockUseDeviceLocation.mockReturnValue({ countryCode: 'HK' });
      expect(await read()).toBe(false);
    });

    it('is not restricted without a resolved country', async () => {
      mockUseDeviceLocation.mockReturnValue({ countryCode: undefined });
      expect(await read()).toBe(false);
    });

    it('is unaffected by a custodial verdict the server gave', async () => {
      // No server verdict covers a wallet with no Blink account behind it.
      serverAnswers(true);
      mockUseDeviceLocation.mockReturnValue({ countryCode: 'HK' });
      expect(await read()).toBe(false);
    });
  });

  describe('with an account-type override', () => {
    // A still-custodial session predicting the phone-less self-custodial account.
    beforeEach(() => setup(AccountType.Custodial));

    const readOverride = async (accountType: AccountType) =>
      (await renderHook(() => useDollarBalanceRestricted(accountType))).result.current;

    it('predicts the self-custodial restriction from the IP, not the session phone', async () => {
      mockUseDeviceLocation.mockReturnValue({ countryCode: 'HK' });
      setIpLookup('FR');
      expect(await readOverride(AccountType.SelfCustodial)).toBe(true);
    });

    it('falls back to the session country when the IP does not resolve', async () => {
      mockUseDeviceLocation.mockReturnValue({ countryCode: 'FR' });
      setIpLookup(undefined);
      expect(await readOverride(AccountType.SelfCustodial)).toBe(true);
    });

    it('prefers the IP over the session country when both resolve', async () => {
      mockUseDeviceLocation.mockReturnValue({ countryCode: 'FR' });
      setIpLookup('HK');
      expect(await readOverride(AccountType.SelfCustodial)).toBe(false);
    });

    it("uses the self-custodial list, not the server's custodial verdict", async () => {
      serverAnswers(true);
      setIpLookup('HK');
      expect(await readOverride(AccountType.SelfCustodial)).toBe(false);
    });

    it('consults IP for the self-custodial prediction', async () => {
      await readOverride(AccountType.SelfCustodial);
      expect(mockUseIpCountryLookup).toHaveBeenCalledWith(true);
    });

    it('never consults IP for the custodial or default evaluations', async () => {
      await readOverride(AccountType.Custodial);
      await read();
      expect(mockUseIpCountryLookup).not.toHaveBeenCalledWith(true);
      expect(mockUseIpCountryLookup).toHaveBeenCalledWith(false);
    });
  });

  describe('useDollarBalanceGated', () => {
    const readGated = async () => (await renderHook(() => useDollarBalanceGated())).result.current;

    beforeEach(() => setup(AccountType.SelfCustodial));

    it('gates in Anon mode with no region resolved at all', async () => {
      mockIsAnonMode = true;
      expect(await readGated()).toBe(true);
    });

    it('gates in a blocked region outside Anon mode', async () => {
      mockUseDeviceLocation.mockReturnValue({ countryCode: 'FR' });
      expect(await readGated()).toBe(true);
    });

    it('does not gate when neither Anon nor the region applies', async () => {
      mockUseDeviceLocation.mockReturnValue({ countryCode: 'AR' });
      expect(await readGated()).toBe(false);
    });
  });

  describe('while the verdict is still resolving', () => {
    beforeEach(() => setup(AccountType.Custodial));

    it('reports the region as pending without claiming a restriction', async () => {
      serverAnswers(false, true);

      expect(await readRestriction()).toEqual({ isRestricted: false, isRegionPending: true });
    });

    it('restricts once the server answers that it is blocked', async () => {
      serverAnswers(true);

      expect(await readRestriction()).toEqual({ isRestricted: true, isRegionPending: false });
    });

    it('settles unrestricted once the server clears it', async () => {
      serverAnswers(false);

      expect(await readRestriction()).toEqual({ isRestricted: false, isRegionPending: false });
    });

    it('settles restricted on an unreachable server rather than holding for good', async () => {
      serverSilent();

      expect(await readRestriction()).toEqual({ isRestricted: true, isRegionPending: false });
    });

    it('settles the self-custodial prediction on the IP even while the device keeps loading', async () => {
      mockUseDeviceLocation.mockReturnValue({ countryCode: undefined, loading: true });
      setIpLookup('FR');

      expect(await readRestriction(AccountType.SelfCustodial)).toEqual({
        isRestricted: true,
        isRegionPending: false,
      });
    });

    /** Anon gates on the mode alone, so no region resolves and nothing pends. */
    it('never pends in Anon mode', async () => {
      mockIsAnonMode = true;
      mockUseActiveWallet.mockReturnValue({ accountType: AccountType.SelfCustodial });
      mockUseDeviceLocation.mockReturnValue({ countryCode: undefined, loading: false });

      expect((await renderHook(() => useDollarBalanceGate())).result.current).toEqual({
        isGated: true,
        isRegionPending: false,
      });
    });
  });

  describe("while the prediction's IP lookup is in flight", () => {
    beforeEach(() => setup(AccountType.Custodial));

    it('holds the prediction pending even though the device country already resolved', async () => {
      mockUseDeviceLocation.mockReturnValue({ countryCode: 'US', loading: false });
      setIpLookup(undefined, false);

      expect(await readRestriction(AccountType.SelfCustodial)).toEqual({
        isRestricted: false,
        isRegionPending: true,
      });
    });

    it('settles restricted once the in-flight IP lands on a blocked country', async () => {
      mockUseDeviceLocation.mockReturnValue({ countryCode: 'US', loading: false });
      setIpLookup('FR', true);

      expect(await readRestriction(AccountType.SelfCustodial)).toEqual({
        isRestricted: true,
        isRegionPending: false,
      });
    });

    it('settles on the session country once the lookup finishes without one', async () => {
      mockUseDeviceLocation.mockReturnValue({ countryCode: 'FR', loading: false });
      setIpLookup(undefined, true);

      expect(await readRestriction(AccountType.SelfCustodial)).toEqual({
        isRestricted: true,
        isRegionPending: false,
      });
    });

    it('leaves the custodial evaluation settled, since it never waits on the IP', async () => {
      mockUseDeviceLocation.mockReturnValue({ countryCode: 'US', loading: false });
      setIpLookup(undefined, false);

      expect(await readRestriction()).toEqual({ isRestricted: false, isRegionPending: false });
    });
  });

  describe('before the self-custodial block-lists have arrived', () => {
    beforeEach(() => setup(AccountType.SelfCustodial));

    it('reports the region pending rather than a verdict off the compiled defaults', async () => {
      mockRemoteConfigReady = false;

      const { isRegionPending, isGated } = (await renderHook(() => useDollarBalanceGate())).result
        .current;

      // A list still being fetched would read as a country nothing restricts, and the
      // surface would settle on it and then flip once the real list lands.
      expect(isRegionPending).toBe(true);
      expect(isGated).toBe(false);
    });

    it('leaves the custodial evaluation settled, whose lists are gone', async () => {
      mockUseActiveWallet.mockReturnValue({ accountType: AccountType.Custodial });
      mockRemoteConfigReady = false;

      expect(await readRestriction()).toEqual({ isRestricted: false, isRegionPending: false });
    });
  });
});
