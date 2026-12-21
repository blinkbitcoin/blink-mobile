import { useOffboardOnlyBulletin } from '@app/screens/account-migration/hooks/use-offboard-only-bulletin';
import { AccountType } from '@app/types/wallet';
import { type WindDown, WindDownReason, WindDownStatus } from '@app/types/wind-down';
import { renderHook } from '@testing-library/react-native';

let mockAccountType: AccountType = AccountType.Custodial;

jest.mock('@app/hooks/use-account-registry', () => ({
  useAccountRegistry: () => ({ activeAccount: { type: mockAccountType } }),
}));

const offboardWindDown: WindDown = {
  status: WindDownStatus.PreCutoff,
  reason: WindDownReason.Region,
  receiveDisabledAt: 1_790_000_000,
  finalDeadline: 1_790_100_000,
  gateArmsAt: 1_790_200_000,
  timezone: 'Asia/Dubai',
};

let mockWindDown: WindDown | null = offboardWindDown;

jest.mock('@app/screens/account-migration/hooks/use-wind-down-status', () => ({
  useWindDownStatus: () => ({ windDown: mockWindDown, isPending: false }),
}));

let mockPhoneCountry: string | undefined = 'AE';

jest.mock('@app/hooks/use-device-location', () => ({
  ...jest.requireActual('@app/hooks/use-device-location'),
  usePhoneCountryCode: () => mockPhoneCountry,
}));

let mockOffboardOnlyCountries: string[] = ['AE', 'NP', 'DZ'];

jest.mock('@app/config/feature-flags-context', () => ({
  useRemoteConfig: () => ({ offboardOnlyCountries: mockOffboardOnlyCountries }),
}));

const mockBalances = {
  btcBalanceSats: 21_000,
  usdBalanceCents: 500,
  isReady: true,
  isSkipped: false,
};
const mockUseCustodialWalletBalances = jest.fn();

jest.mock('@app/screens/account-migration/hooks/use-custodial-wallet-balances', () => ({
  useCustodialWalletBalances: (options: { skip?: boolean }) => {
    mockUseCustodialWalletBalances(options);
    return { ...mockBalances, isSkipped: mockBalances.isSkipped || Boolean(options.skip) };
  },
}));

describe('useOffboardOnlyBulletin', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockAccountType = AccountType.Custodial;
    mockWindDown = offboardWindDown;
    mockPhoneCountry = 'AE';
    mockOffboardOnlyCountries = ['AE', 'NP', 'DZ'];
    mockBalances.btcBalanceSats = 21_000;
    mockBalances.usdBalanceCents = 500;
    mockBalances.isReady = true;
    mockBalances.isSkipped = false;
  });

  it('shows for a funded custodial account registered in an offboard-only country', async () => {
    const { result } = await renderHook(() => useOffboardOnlyBulletin());

    expect(result.current.isVisible).toBe(true);
  });

  it("carries the server's dates, phase and timezone for the card", async () => {
    mockWindDown = { ...offboardWindDown, status: WindDownStatus.ReceiveDisabled };

    const { result } = await renderHook(() => useOffboardOnlyBulletin());

    expect(result.current.status).toBe(WindDownStatus.ReceiveDisabled);
    expect(result.current.deadlineTimestamp).toBe(offboardWindDown.finalDeadline);
    expect(result.current.receiveDisabledTimestamp).toBe(offboardWindDown.receiveDisabledAt);
    expect(result.current.timezone).toBe(offboardWindDown.timezone);
  });

  /** The card is dated by the server: with no wind-down there is no date to show. */
  it('hides when the server reports no wind-down for the account', async () => {
    mockWindDown = null;

    const { result } = await renderHook(() => useOffboardOnlyBulletin());

    expect(result.current.isVisible).toBe(false);
  });

  it('skips the balance query when the server reports no wind-down', async () => {
    mockWindDown = null;

    await renderHook(() => useOffboardOnlyBulletin());

    expect(mockUseCustodialWalletBalances).toHaveBeenCalledWith({ skip: true });
  });

  it('never shows for a self-custodial account', async () => {
    mockAccountType = AccountType.SelfCustodial;

    const { result } = await renderHook(() => useOffboardOnlyBulletin());

    expect(result.current.isVisible).toBe(false);
  });

  it('hides for a registered country outside the offboard list', async () => {
    mockPhoneCountry = 'SV';

    const { result } = await renderHook(() => useOffboardOnlyBulletin());

    expect(result.current.isVisible).toBe(false);
  });

  it('hides everywhere once ops empties the remote list after the deadline', async () => {
    mockOffboardOnlyCountries = [];

    const { result } = await renderHook(() => useOffboardOnlyBulletin());

    expect(result.current.isVisible).toBe(false);
  });

  it('hides once the funds are withdrawn: both balances settled at zero', async () => {
    mockBalances.btcBalanceSats = 0;
    mockBalances.usdBalanceCents = 0;

    const { result } = await renderHook(() => useOffboardOnlyBulletin());

    expect(result.current.isVisible).toBe(false);
  });

  it('keeps showing while balances are unknown, never reading loading zeros as drained', async () => {
    mockBalances.btcBalanceSats = 0;
    mockBalances.usdBalanceCents = 0;
    mockBalances.isReady = false;

    const { result } = await renderHook(() => useOffboardOnlyBulletin());

    expect(result.current.isVisible).toBe(true);
  });

  it('hides when the phone country cannot be parsed', async () => {
    mockPhoneCountry = undefined;

    const { result } = await renderHook(() => useOffboardOnlyBulletin());

    expect(result.current.isVisible).toBe(false);
  });

  it('skips the balance query when the country gate already hides the card', async () => {
    mockPhoneCountry = 'SV';

    await renderHook(() => useOffboardOnlyBulletin());

    expect(mockUseCustodialWalletBalances).toHaveBeenCalledWith({ skip: true });
  });

  it('skips the balance query for a self-custodial account', async () => {
    mockAccountType = AccountType.SelfCustodial;

    await renderHook(() => useOffboardOnlyBulletin());

    expect(mockUseCustodialWalletBalances).toHaveBeenCalledWith({ skip: true });
  });

  it('runs the balance query only when the card can actually show', async () => {
    await renderHook(() => useOffboardOnlyBulletin());

    expect(mockUseCustodialWalletBalances).toHaveBeenCalledWith({ skip: false });
  });
});
