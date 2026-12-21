import { GateReason, type RestrictionVerdict, RestrictionVerdictStatus } from '@app/types/account';
import { AccountType } from '@app/types/wallet';
import { renderHook } from '@testing-library/react-native';

const mockUseDeviceLocation = jest.fn();
const mockUseRemoteConfig = jest.fn();
let mockRemoteConfigReady = true;
const mockUseActiveWallet = jest.fn();
let mockCustodialVerdict: RestrictionVerdict = {
  status: RestrictionVerdictStatus.Pending,
};

jest.mock('@app/utils/ip-country-lookup');

jest.mock('@app/hooks/use-device-location', () => ({
  __esModule: true,
  ...jest.requireActual('@app/hooks/use-device-location'),
  default: () => mockUseDeviceLocation(),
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

jest.mock('@app/custodial/providers/restrictions', () => ({
  ...jest.requireActual('@app/custodial/providers/restrictions'),
  useCustodialRestrictions: () => ({
    verdict: mockCustodialVerdict,
  }),
}));

import { useTransferGate, useTransferGated } from '@app/hooks/use-transfer-blocked';

/** The server's answer, for the custodial cases. Self-custodial is the setup default and
 *  never reads the verdict. */
const serverAnswers = (transfer: boolean) => {
  mockCustodialVerdict = {
    status: RestrictionVerdictStatus.Served,
    restrictions: { dollarBalance: false, transfer },
  };
};

const setup = (): void => {
  jest.clearAllMocks();
  mockRemoteConfigReady = true;
  mockIsAnonMode = false;
  mockUseDeviceLocation.mockReturnValue({ countryCode: undefined, source: undefined });
  mockUseRemoteConfig.mockReturnValue({
    selfCustodialDollarBalanceBlockedCountries: [],
    selfCustodialTransferBlockedCountries: ['FR'],
  });
  mockUseActiveWallet.mockReturnValue({ accountType: AccountType.SelfCustodial });
  serverAnswers(false);
};

/** Outside Anon (the setup default), the gate reduces to the region policy. */
const read = async () => (await renderHook(() => useTransferGated())).result.current;

describe('useTransferGated — region policy', () => {
  beforeEach(setup);

  it('blocks a self-custodial transfer when the country is in the self-custodial list', async () => {
    mockUseDeviceLocation.mockReturnValue({ countryCode: 'FR' });
    expect(await read()).toBe(true);
  });

  it('blocks a custodial transfer when the server says so', async () => {
    mockUseActiveWallet.mockReturnValue({ accountType: AccountType.Custodial });
    serverAnswers(true);
    expect(await read()).toBe(true);
  });

  it('answers each account type from its own source, so the two can diverge', async () => {
    // The self-custodial list carries FR; the server clears the custodial account.
    mockUseDeviceLocation.mockReturnValue({ countryCode: 'FR' });

    mockUseActiveWallet.mockReturnValue({ accountType: AccountType.SelfCustodial });
    expect(await read()).toBe(true);

    mockUseActiveWallet.mockReturnValue({ accountType: AccountType.Custodial });
    serverAnswers(false);
    expect(await read()).toBe(false);
  });

  it('returns false when the self-custodial list does not carry the country', async () => {
    mockUseDeviceLocation.mockReturnValue({ countryCode: 'AR' });
    expect(await read()).toBe(false);
  });

  it('is case-insensitive on the device country', async () => {
    mockUseDeviceLocation.mockReturnValue({ countryCode: 'fr' });
    expect(await read()).toBe(true);
  });

  it('returns false without a resolved country', async () => {
    mockUseDeviceLocation.mockReturnValue({ countryCode: undefined });
    expect(await read()).toBe(false);
  });

  it('gates a custodial account once asking has stopped working', async () => {
    // No region determined, no gated feature: UnknownRegionPolicy = FAIL_CLOSED.
    mockUseActiveWallet.mockReturnValue({ accountType: AccountType.Custodial });
    mockCustodialVerdict = { status: RestrictionVerdictStatus.Unknown };

    expect(await read()).toBe(true);
  });

  describe('useTransferGated', () => {
    const readGated = async () => (await renderHook(() => useTransferGated())).result.current;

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

  describe('while the region is still resolving', () => {
    const readGate = async () => (await renderHook(() => useTransferGate())).result.current;

    it('reports the region as pending without claiming a gate', async () => {
      mockUseDeviceLocation.mockReturnValue({ countryCode: undefined, loading: true });

      expect(await readGate()).toEqual({ isGated: false, isRegionPending: true, reason: null });
    });

    it('gates once the region resolves to a blocked country', async () => {
      mockUseDeviceLocation.mockReturnValue({ countryCode: 'FR', loading: false });

      expect(await readGate()).toEqual({
        isGated: true,
        isRegionPending: false,
        reason: GateReason.Region,
      });
    });

    it('settles ungated once the region resolves to an allowed country', async () => {
      mockUseDeviceLocation.mockReturnValue({ countryCode: 'AR', loading: false });

      expect(await readGate()).toEqual({ isGated: false, isRegionPending: false, reason: null });
    });

    /** Anon gates on the mode alone, so no region resolves and nothing pends. */
    it('never pends in Anon mode', async () => {
      mockIsAnonMode = true;
      mockUseDeviceLocation.mockReturnValue({ countryCode: undefined, loading: false });

      expect(await readGate()).toEqual({
        isGated: true,
        isRegionPending: false,
        reason: GateReason.Anon,
      });
    });

    it('pends a custodial account while the server has not answered', async () => {
      mockUseActiveWallet.mockReturnValue({ accountType: AccountType.Custodial });
      mockCustodialVerdict = { status: RestrictionVerdictStatus.Pending };

      expect(await readGate()).toEqual({ isGated: false, isRegionPending: true, reason: null });
    });

    it('names the region once the server decides the block', async () => {
      mockUseActiveWallet.mockReturnValue({ accountType: AccountType.Custodial });
      serverAnswers(true);

      expect(await readGate()).toEqual({
        isGated: true,
        isRegionPending: false,
        reason: GateReason.Region,
      });
    });

    /** The gate closes by policy, but the surface must not read it as a decided region. */
    it('names the unknown region once asking has stopped working', async () => {
      mockUseActiveWallet.mockReturnValue({ accountType: AccountType.Custodial });
      mockCustodialVerdict = { status: RestrictionVerdictStatus.Unknown };

      expect(await readGate()).toEqual({
        isGated: true,
        isRegionPending: false,
        reason: GateReason.UnknownRegion,
      });
    });
  });

  describe('before the block-lists have arrived', () => {
    it('reports the region pending rather than a verdict off the compiled defaults', async () => {
      mockRemoteConfigReady = false;

      const { isRegionPending, isGated } = (await renderHook(() => useTransferGate())).result
        .current;

      // A list still being fetched would read as a country nothing restricts, and the
      // surface would settle on it and then flip once the real list lands.
      expect(isRegionPending).toBe(true);
      expect(isGated).toBe(false);
    });
  });
});
