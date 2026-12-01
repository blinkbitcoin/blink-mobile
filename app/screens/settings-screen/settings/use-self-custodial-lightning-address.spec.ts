import { useSelfCustodialLightningAddress } from '@app/screens/settings-screen/settings/use-self-custodial-lightning-address';
import { renderHook } from '@testing-library/react-native';

const mockUseAccountRegistry = jest.fn();
const mockUseSelfCustodialWallet = jest.fn();

jest.mock('@app/hooks/use-account-registry', () => ({
  useAccountRegistry: () => mockUseAccountRegistry(),
}));

jest.mock('@app/self-custodial/providers/wallet', () => ({
  useSelfCustodialWallet: () => mockUseSelfCustodialWallet(),
}));

const entries = [
  { id: 'sc-1', lightningAddress: 'alice@breez.tips' },
  { id: 'sc-2', lightningAddress: 'bob@breez.tips' },
  { id: 'sc-3' },
];

const renderAddressHook = () => renderHook(() => useSelfCustodialLightningAddress());

describe('useSelfCustodialLightningAddress', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseAccountRegistry.mockReturnValue({
      activeAccount: { id: 'sc-2' },
      selfCustodialEntries: entries,
    });
    mockUseSelfCustodialWallet.mockReturnValue({ lightningAddress: null });
  });

  it('prefers the live SDK address over the persisted one', () => {
    mockUseSelfCustodialWallet.mockReturnValue({ lightningAddress: 'live@breez.tips' });

    const { result } = renderAddressHook();

    expect(result.current).toBe('live@breez.tips');
  });

  it('falls back to the persisted address of the active account', () => {
    const { result } = renderAddressHook();

    expect(result.current).toBe('bob@breez.tips');
  });

  it('falls back when the live address is undefined', () => {
    mockUseSelfCustodialWallet.mockReturnValue({ lightningAddress: undefined });

    const { result } = renderAddressHook();

    expect(result.current).toBe('bob@breez.tips');
  });

  it('returns null when the active entry has no persisted address', () => {
    mockUseAccountRegistry.mockReturnValue({
      activeAccount: { id: 'sc-3' },
      selfCustodialEntries: entries,
    });

    const { result } = renderAddressHook();

    expect(result.current).toBeNull();
  });

  it('returns null when no entry matches the active account', () => {
    mockUseAccountRegistry.mockReturnValue({
      activeAccount: { id: 'custodial' },
      selfCustodialEntries: entries,
    });

    const { result } = renderAddressHook();

    expect(result.current).toBeNull();
  });

  it('returns null when there is no active account', () => {
    mockUseAccountRegistry.mockReturnValue({
      activeAccount: undefined,
      selfCustodialEntries: entries,
    });

    const { result } = renderAddressHook();

    expect(result.current).toBeNull();
  });
});
