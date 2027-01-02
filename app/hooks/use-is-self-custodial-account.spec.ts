import { useIsSelfCustodialAccount } from '@app/hooks/use-is-self-custodial-account';
import { AccountType, ActiveWalletStatus } from '@app/types/wallet';
import { renderHook } from '@testing-library/react-native';

const mockUseActiveWallet = jest.fn();

jest.mock('@app/hooks/use-active-wallet', () => ({
  useActiveWallet: () => mockUseActiveWallet(),
}));

describe('useIsSelfCustodialAccount', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('is true for a self-custodial account with a ready wallet', async () => {
    mockUseActiveWallet.mockReturnValue({
      accountType: AccountType.SelfCustodial,
      status: ActiveWalletStatus.Ready,
      isSelfCustodial: true,
    });

    const { result } = await renderHook(() => useIsSelfCustodialAccount());

    expect(result.current).toBe(true);
  });

  it('stays true while the wallet is loading or unavailable, unlike isSelfCustodial', async () => {
    mockUseActiveWallet.mockReturnValue({
      accountType: AccountType.SelfCustodial,
      status: ActiveWalletStatus.Unavailable,
      // useActiveWallet withholds this until the wallet is usable.
      isSelfCustodial: false,
    });

    const { result } = await renderHook(() => useIsSelfCustodialAccount());

    expect(result.current).toBe(true);
  });

  it('is false for a custodial account', async () => {
    mockUseActiveWallet.mockReturnValue({
      accountType: AccountType.Custodial,
      status: ActiveWalletStatus.Ready,
      isSelfCustodial: false,
    });

    const { result } = await renderHook(() => useIsSelfCustodialAccount());

    expect(result.current).toBe(false);
  });
});
