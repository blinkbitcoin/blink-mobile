import { GateReason, type RestrictionVerdict, RestrictionVerdictStatus } from '@app/types/account';
import { AccountType } from '@app/types/wallet';
import { renderHook } from '@testing-library/react-native';

const mockUseDeviceLocation = jest.fn();
const mockUseRemoteConfig = jest.fn();
let mockRemoteConfigReady = true;
const mockUseActiveWallet = jest.fn();
const mockUseIpCountryLookup = jest.fn();
let mockCustodialVerdict: RestrictionVerdict = {
  status: RestrictionVerdictStatus.Pending,
};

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

let mockHasSparkToken = true;
jest.mock('@app/self-custodial/hooks/use-spark-network', () => ({
  useHasSparkToken: () => mockHasSparkToken,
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

jest.mock('@app/custodial/providers/restrictions', () => ({
  ...jest.requireActual('@app/custodial/providers/restrictions'),
  useCustodialRestrictions: () => ({
    verdict: mockCustodialVerdict,
  }),
}));

import {
  useDollarBalanceGate,
  useDollarBalanceGated,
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
const serverAnswers = (dollarBalance: boolean): void => {
  mockCustodialVerdict = {
    status: RestrictionVerdictStatus.Served,
    restrictions: { dollarBalance, transfer: false },
  };
};

const serverPending = (): void => {
  mockCustodialVerdict = { status: RestrictionVerdictStatus.Pending };
};

/** Asking has stopped working: the retries failed and no answer came back. */
const serverUnreachable = (): void => {
  mockCustodialVerdict = { status: RestrictionVerdictStatus.Unknown };
};

const noAccountToAsk = (): void => {
  mockCustodialVerdict = { status: RestrictionVerdictStatus.NoAccount };
};

const setup = (accountType: AccountType): void => {
  jest.clearAllMocks();
  mockRemoteConfigReady = true;
  mockIsAnonMode = false;
  mockHasSparkToken = true;
  mockUseDeviceLocation.mockReturnValue({ countryCode: undefined, source: undefined });
  mockUseRemoteConfig.mockReturnValue(remoteConfig);
  mockUseActiveWallet.mockReturnValue({ accountType });
  setIpLookup(undefined);
  serverAnswers(false);
};

const read = async () =>
  (await renderHook(() => useDollarBalanceRestriction())).result.current.isRestricted;

const readRestriction = async (accountTypeOverride?: AccountType) =>
  (await renderHook(() => useDollarBalanceRestriction(accountTypeOverride))).result.current;

describe('useDollarBalanceRestriction', () => {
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

    it('is restricted when asking has stopped working', async () => {
      // No region determined, no gated feature: UnknownRegionPolicy = FAIL_CLOSED.
      serverUnreachable();
      expect(await read()).toBe(true);
    });

    it('is not restricted without an account to ask about', async () => {
      noAccountToAsk();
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
      (await renderHook(() => useDollarBalanceRestriction(accountType))).result.current
        .isRestricted;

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

    it('gates on a network with no dollar token, wherever the user is', async () => {
      mockUseDeviceLocation.mockReturnValue({ countryCode: 'AR' });
      mockHasSparkToken = false;
      expect(await readGated()).toBe(true);
    });

    /** Custodial dollars live on the server, which has its own on every network. */
    it('leaves a custodial account open on a network with no dollar token', async () => {
      setup(AccountType.Custodial);
      mockHasSparkToken = false;
      expect(await readGated()).toBe(false);
    });
  });

  /** The surface's copy reads the reason, so a gate closed by an unanswered query must
   *  never be told apart from a decided one by the surface itself. */
  describe('useDollarBalanceGate reason', () => {
    const readReason = async () =>
      (await renderHook(() => useDollarBalanceGate())).result.current.reason;

    beforeEach(() => setup(AccountType.Custodial));

    it('names Anon when the mode gates on its own', async () => {
      setup(AccountType.SelfCustodial);
      mockIsAnonMode = true;

      expect(await readReason()).toBe(GateReason.Anon);
    });

    it('names the network when it has no dollar token', async () => {
      setup(AccountType.SelfCustodial);
      mockHasSparkToken = false;

      expect(await readReason()).toBe(GateReason.Network);
    });

    /** Enhanced mode would not bring the token back, so its prompt must not be offered. */
    it('names the network over Anon, whose remedy cannot open it', async () => {
      setup(AccountType.SelfCustodial);
      mockHasSparkToken = false;
      mockIsAnonMode = true;

      expect(await readReason()).toBe(GateReason.Network);
    });

    it('names the region when the server decided the restriction', async () => {
      serverAnswers(true);

      expect(await readReason()).toBe(GateReason.Region);
    });

    it('names the unknown region when asking has stopped working', async () => {
      serverUnreachable();

      expect(await readReason()).toBe(GateReason.UnknownRegion);
    });

    it('names nothing while the verdict is still resolving', async () => {
      serverPending();

      expect(await readReason()).toBeNull();
    });

    it('names nothing once the server clears the balance', async () => {
      serverAnswers(false);

      expect(await readReason()).toBeNull();
    });
  });

  describe('while the verdict is still resolving', () => {
    beforeEach(() => setup(AccountType.Custodial));

    it('reports the region as pending without claiming a restriction', async () => {
      serverPending();

      expect(await readRestriction()).toEqual({
        isRestricted: false,
        isRegionPending: true,
        isRegionDetermined: false,
      });
    });

    it('restricts once the server answers that it is blocked', async () => {
      serverAnswers(true);

      expect(await readRestriction()).toEqual({
        isRestricted: true,
        isRegionPending: false,
        isRegionDetermined: true,
      });
    });

    it('settles unrestricted once the server clears it', async () => {
      serverAnswers(false);

      expect(await readRestriction()).toEqual({
        isRestricted: false,
        isRegionPending: false,
        isRegionDetermined: true,
      });
    });

    it('settles restricted on an unreachable server, with the region still undetermined', async () => {
      serverUnreachable();

      expect(await readRestriction()).toEqual({
        isRestricted: true,
        isRegionPending: false,
        isRegionDetermined: false,
      });
    });

    it('settles the self-custodial prediction on the IP even while the device keeps loading', async () => {
      mockUseDeviceLocation.mockReturnValue({ countryCode: undefined, loading: true });
      setIpLookup('FR');

      expect(await readRestriction(AccountType.SelfCustodial)).toEqual({
        isRestricted: true,
        isRegionPending: false,
        isRegionDetermined: true,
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
        reason: GateReason.Anon,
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
        isRegionDetermined: true,
      });
    });

    it('settles restricted once the in-flight IP lands on a blocked country', async () => {
      mockUseDeviceLocation.mockReturnValue({ countryCode: 'US', loading: false });
      setIpLookup('FR', true);

      expect(await readRestriction(AccountType.SelfCustodial)).toEqual({
        isRestricted: true,
        isRegionPending: false,
        isRegionDetermined: true,
      });
    });

    it('settles on the session country once the lookup finishes without one', async () => {
      mockUseDeviceLocation.mockReturnValue({ countryCode: 'FR', loading: false });
      setIpLookup(undefined, true);

      expect(await readRestriction(AccountType.SelfCustodial)).toEqual({
        isRestricted: true,
        isRegionPending: false,
        isRegionDetermined: true,
      });
    });

    it('leaves the custodial evaluation settled, since it never waits on the IP', async () => {
      mockUseDeviceLocation.mockReturnValue({ countryCode: 'US', loading: false });
      setIpLookup(undefined, false);

      expect(await readRestriction()).toEqual({
        isRestricted: false,
        isRegionPending: false,
        isRegionDetermined: true,
      });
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

      expect(await readRestriction()).toEqual({
        isRestricted: false,
        isRegionPending: false,
        isRegionDetermined: true,
      });
    });
  });
});
