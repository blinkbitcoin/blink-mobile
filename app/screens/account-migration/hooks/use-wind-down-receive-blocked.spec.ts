import { useWindDownReceiveBlocked } from '@app/screens/account-migration/hooks/use-wind-down-receive-blocked';
import { AccountType } from '@app/types/wallet';
import { WindDownStatus } from '@app/types/wind-down';
import { renderHook } from '@testing-library/react-native';

let mockAccountType: AccountType = AccountType.Custodial;

jest.mock('@app/hooks/use-account-registry', () => ({
  useAccountRegistry: () => ({ activeAccount: { type: mockAccountType } }),
}));

let mockStatus: WindDownStatus | null = WindDownStatus.PreCutoff;

jest.mock('@app/screens/account-migration/hooks/use-wind-down-status', () => ({
  useWindDownStatus: () => ({
    windDown: mockStatus === null ? null : { status: mockStatus },
    isPending: false,
  }),
}));

describe('useWindDownReceiveBlocked', () => {
  beforeEach(() => {
    mockAccountType = AccountType.Custodial;
    mockStatus = WindDownStatus.PreCutoff;
  });

  it('blocks a custodial account once the server disables receiving', async () => {
    mockStatus = WindDownStatus.ReceiveDisabled;

    const { result } = await renderHook(() => useWindDownReceiveBlocked());

    expect(result.current).toBe(true);
  });

  it('keeps blocking through the terminal gate', async () => {
    mockStatus = WindDownStatus.GatedClosed;

    const { result } = await renderHook(() => useWindDownReceiveBlocked());

    expect(result.current).toBe(true);
  });

  it('stays open before the receive cutoff', async () => {
    const { result } = await renderHook(() => useWindDownReceiveBlocked());

    expect(result.current).toBe(false);
  });

  it('stays open for an account the wind-down does not affect', async () => {
    mockStatus = null;

    const { result } = await renderHook(() => useWindDownReceiveBlocked());

    expect(result.current).toBe(false);
  });

  it('never blocks a self-custodial account', async () => {
    mockAccountType = AccountType.SelfCustodial;
    mockStatus = WindDownStatus.ReceiveDisabled;

    const { result } = await renderHook(() => useWindDownReceiveBlocked());

    expect(result.current).toBe(false);
  });
});
