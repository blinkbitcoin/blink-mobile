import { act, renderHook } from '@testing-library/react-native';

import { useReceiveAssetMode } from '@app/self-custodial/hooks/use-receive-asset-mode';

const mockSelfCustodialWallet = jest.fn();
const mockPersistentState = jest.fn();
const mockUseDollarBalanceGate = jest.fn();

jest.mock('@app/self-custodial/providers/wallet', () => ({
  useSelfCustodialWallet: () => mockSelfCustodialWallet(),
}));

jest.mock('@app/hooks/use-dollar-balance-restricted', () => ({
  useDollarBalanceGate: () => mockUseDollarBalanceGate(),
}));

jest.mock('@app/store/persistent-state', () => ({
  usePersistentStateContext: () => ({
    persistentState: mockPersistentState(),
    updateState: jest.fn(),
  }),
}));

describe('useReceiveAssetMode', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockPersistentState.mockReturnValue({});
    mockUseDollarBalanceGate.mockReturnValue({
      isGated: false,
      isRegionPending: false,
    });
  });

  describe('initial state', () => {
    it('defaults to Bitcoin when stable balance is inactive', () => {
      mockSelfCustodialWallet.mockReturnValue({ isStableBalanceActive: false });
      const { result } = renderHook(() => useReceiveAssetMode());
      expect(result.current.assetMode).toBe('bitcoin');
      expect(result.current.isToggleDisabled).toBe(false);
    });

    it('starts on Dollar and locks the toggle when stable balance is active', () => {
      mockSelfCustodialWallet.mockReturnValue({ isStableBalanceActive: true });
      const { result } = renderHook(() => useReceiveAssetMode());
      expect(result.current.assetMode).toBe('dollar');
      expect(result.current.isToggleDisabled).toBe(true);
    });

    it('starts on Dollar when default account preference is USD', () => {
      mockSelfCustodialWallet.mockReturnValue({ isStableBalanceActive: false });
      mockPersistentState.mockReturnValue({
        activeAccountId: 'self-custodial-id',
        selfCustodialDefaultWalletCurrencyByAccountId: { 'self-custodial-id': 'USD' },
      });
      const { result } = renderHook(() => useReceiveAssetMode());
      expect(result.current.assetMode).toBe('dollar');
      expect(result.current.isToggleDisabled).toBe(false);
    });

    it('starts on Bitcoin when default account preference is BTC', () => {
      mockSelfCustodialWallet.mockReturnValue({ isStableBalanceActive: false });
      mockPersistentState.mockReturnValue({
        activeAccountId: 'self-custodial-id',
        selfCustodialDefaultWalletCurrencyByAccountId: { 'self-custodial-id': 'BTC' },
      });
      const { result } = renderHook(() => useReceiveAssetMode());
      expect(result.current.assetMode).toBe('bitcoin');
    });

    it('stable-balance active overrides default account preference', () => {
      mockSelfCustodialWallet.mockReturnValue({ isStableBalanceActive: true });
      mockPersistentState.mockReturnValue({
        activeAccountId: 'self-custodial-id',
        selfCustodialDefaultWalletCurrencyByAccountId: { 'self-custodial-id': 'BTC' },
      });
      const { result } = renderHook(() => useReceiveAssetMode());
      expect(result.current.assetMode).toBe('dollar');
      expect(result.current.isToggleDisabled).toBe(true);
    });
  });

  describe('setAssetMode', () => {
    it('updates the mode when the toggle is free', () => {
      mockSelfCustodialWallet.mockReturnValue({ isStableBalanceActive: false });
      const { result } = renderHook(() => useReceiveAssetMode());

      act(() => {
        result.current.setAssetMode('dollar');
      });

      expect(result.current.assetMode).toBe('dollar');
    });
  });

  describe('re-alignment when stable balance toggles ON mid-session', () => {
    it('snaps Bitcoin back to Dollar', () => {
      mockSelfCustodialWallet.mockReturnValue({ isStableBalanceActive: false });
      const { result, rerender } = renderHook(() => useReceiveAssetMode());

      expect(result.current.assetMode).toBe('bitcoin');

      mockSelfCustodialWallet.mockReturnValue({ isStableBalanceActive: true });
      rerender({});

      expect(result.current.assetMode).toBe('dollar');
      expect(result.current.isToggleDisabled).toBe(true);
    });

    it('does NOT reset Dollar to Bitcoin when stable balance toggles OFF', () => {
      // Asymmetry is intentional: ON re-aligns to Dollar to enforce the new
      // sweep policy, but OFF preserves the user's last explicit choice so a
      // future "fix" that resets to BTC would silently regress receive intent.
      mockSelfCustodialWallet.mockReturnValue({ isStableBalanceActive: true });
      const { result, rerender } = renderHook(() => useReceiveAssetMode());

      expect(result.current.assetMode).toBe('dollar');

      mockSelfCustodialWallet.mockReturnValue({ isStableBalanceActive: false });
      rerender({});

      expect(result.current.assetMode).toBe('dollar');
      expect(result.current.isToggleDisabled).toBe(false);
    });
  });

  describe('while the region is still resolving', () => {
    beforeEach(() => {
      mockUseDollarBalanceGate.mockReturnValue({
        isGated: false,
        isRegionPending: true,
      });
    });

    /** The caller gates request generation on `loading`, so an unresolved region must not
     *  read as settled and let a Dollar request out before the verdict lands. */
    it('stays loading even once the stable-balance setting has resolved', () => {
      mockSelfCustodialWallet.mockReturnValue({ isStableBalanceActive: false });

      const { result } = renderHook(() => useReceiveAssetMode());

      expect(result.current.loading).toBe(true);
    });

    it('keeps the Dollar default rather than seeding Bitcoin from the unresolved region', () => {
      mockSelfCustodialWallet.mockReturnValue({ isStableBalanceActive: false });
      mockPersistentState.mockReturnValue({
        activeAccountId: 'self-custodial-id',
        selfCustodialDefaultWalletCurrencyByAccountId: { 'self-custodial-id': 'USD' },
      });

      const { result } = renderHook(() => useReceiveAssetMode());

      expect(result.current.assetMode).toBe('dollar');
    });

    it('stops loading and locks to Bitcoin once the region resolves to a restriction', () => {
      mockSelfCustodialWallet.mockReturnValue({ isStableBalanceActive: false });
      mockPersistentState.mockReturnValue({
        activeAccountId: 'self-custodial-id',
        selfCustodialDefaultWalletCurrencyByAccountId: { 'self-custodial-id': 'USD' },
      });
      const { result, rerender } = renderHook(() => useReceiveAssetMode());

      mockUseDollarBalanceGate.mockReturnValue({
        isGated: true,
        isRegionPending: false,
      });
      rerender({});

      expect(result.current.loading).toBe(false);
      expect(result.current.assetMode).toBe('bitcoin');
    });

    it('stops loading and keeps the Dollar default once the region resolves unrestricted', () => {
      mockSelfCustodialWallet.mockReturnValue({ isStableBalanceActive: false });
      mockPersistentState.mockReturnValue({
        activeAccountId: 'self-custodial-id',
        selfCustodialDefaultWalletCurrencyByAccountId: { 'self-custodial-id': 'USD' },
      });
      const { result, rerender } = renderHook(() => useReceiveAssetMode());

      mockUseDollarBalanceGate.mockReturnValue({
        isGated: false,
        isRegionPending: false,
      });
      rerender({});

      expect(result.current.loading).toBe(false);
      expect(result.current.assetMode).toBe('dollar');
    });
  });

  describe('loading flag (boot window)', () => {
    it('is true while isStableBalanceActive is undefined and assetMode placeholder is Bitcoin', () => {
      mockSelfCustodialWallet.mockReturnValue({ isStableBalanceActive: undefined });
      const { result } = renderHook(() => useReceiveAssetMode());
      expect(result.current.loading).toBe(true);
      expect(result.current.assetMode).toBe('bitcoin');
      expect(result.current.isToggleDisabled).toBe(false);
    });

    it('flips to false and re-aligns to Dollar when settings resolve to active', () => {
      mockSelfCustodialWallet.mockReturnValue({ isStableBalanceActive: undefined });
      const { result, rerender } = renderHook(() => useReceiveAssetMode());

      expect(result.current.loading).toBe(true);
      expect(result.current.assetMode).toBe('bitcoin');

      mockSelfCustodialWallet.mockReturnValue({ isStableBalanceActive: true });
      rerender({});

      expect(result.current.loading).toBe(false);
      expect(result.current.assetMode).toBe('dollar');
      expect(result.current.isToggleDisabled).toBe(true);
    });

    it('flips to false and keeps Bitcoin when settings resolve to inactive', () => {
      mockSelfCustodialWallet.mockReturnValue({ isStableBalanceActive: undefined });
      const { result, rerender } = renderHook(() => useReceiveAssetMode());

      mockSelfCustodialWallet.mockReturnValue({ isStableBalanceActive: false });
      rerender({});

      expect(result.current.loading).toBe(false);
      expect(result.current.assetMode).toBe('bitcoin');
      expect(result.current.isToggleDisabled).toBe(false);
    });

    it('exposes both modes on Lightning while loading (no premature restriction)', () => {
      mockSelfCustodialWallet.mockReturnValue({ isStableBalanceActive: undefined });
      const { result } = renderHook(() => useReceiveAssetMode());
      expect(result.current.availableModesForRail('lightning')).toEqual(['bitcoin', 'dollar']);
    });

    it('restricts the Onchain rail to Bitcoin even while loading', () => {
      mockSelfCustodialWallet.mockReturnValue({ isStableBalanceActive: undefined });
      const { result } = renderHook(() => useReceiveAssetMode());
      expect(result.current.availableModesForRail('onchain')).toEqual(['bitcoin']);
    });

    it('setAssetMode applies during loading so the user can pre-select', () => {
      mockSelfCustodialWallet.mockReturnValue({ isStableBalanceActive: undefined });
      const { result } = renderHook(() => useReceiveAssetMode());

      expect(result.current.assetMode).toBe('bitcoin');
      act(() => {
        result.current.setAssetMode('dollar');
      });
      expect(result.current.assetMode).toBe('dollar');
    });
  });

  describe('availableModesForRail', () => {
    it('restricts the Onchain rail to Bitcoin regardless of asset mode', () => {
      mockSelfCustodialWallet.mockReturnValue({ isStableBalanceActive: false });
      const { result } = renderHook(() => useReceiveAssetMode());
      expect(result.current.availableModesForRail('onchain')).toEqual(['bitcoin']);
    });

    it('restricts the Lightning rail to Dollar when stable balance is active', () => {
      mockSelfCustodialWallet.mockReturnValue({ isStableBalanceActive: true });
      const { result } = renderHook(() => useReceiveAssetMode());
      expect(result.current.availableModesForRail('lightning')).toEqual(['dollar']);
    });

    it('exposes both modes on Lightning when stable balance is inactive', () => {
      mockSelfCustodialWallet.mockReturnValue({ isStableBalanceActive: false });
      const { result } = renderHook(() => useReceiveAssetMode());
      expect(result.current.availableModesForRail('lightning')).toEqual(['bitcoin', 'dollar']);
    });
  });

  describe('dollar-balance restriction', () => {
    it('locks to Bitcoin and disables the toggle even when the preference is Dollar', () => {
      mockUseDollarBalanceGate.mockReturnValue({
        isGated: true,
        isRegionPending: false,
      });
      mockSelfCustodialWallet.mockReturnValue({ isStableBalanceActive: false });
      mockPersistentState.mockReturnValue({
        activeAccountId: 'self-custodial-id',
        selfCustodialDefaultWalletCurrencyByAccountId: { 'self-custodial-id': 'USD' },
      });
      const { result } = renderHook(() => useReceiveAssetMode());
      expect(result.current.assetMode).toBe('bitcoin');
      expect(result.current.isToggleDisabled).toBe(true);
    });

    it('locks to Bitcoin even when stable balance is active', () => {
      mockUseDollarBalanceGate.mockReturnValue({
        isGated: true,
        isRegionPending: false,
      });
      mockSelfCustodialWallet.mockReturnValue({ isStableBalanceActive: true });
      const { result } = renderHook(() => useReceiveAssetMode());
      expect(result.current.assetMode).toBe('bitcoin');
      expect(result.current.isToggleDisabled).toBe(true);
    });

    it('exposes only Bitcoin on the Lightning rail', () => {
      mockUseDollarBalanceGate.mockReturnValue({
        isGated: true,
        isRegionPending: false,
      });
      mockSelfCustodialWallet.mockReturnValue({ isStableBalanceActive: false });
      const { result } = renderHook(() => useReceiveAssetMode());
      expect(result.current.availableModesForRail('lightning')).toEqual(['bitcoin']);
    });

    it('snaps back to Bitcoin when the restriction turns on mid-session', () => {
      mockSelfCustodialWallet.mockReturnValue({ isStableBalanceActive: true });
      const { result, rerender } = renderHook(() => useReceiveAssetMode());
      expect(result.current.assetMode).toBe('dollar');

      mockUseDollarBalanceGate.mockReturnValue({
        isGated: true,
        isRegionPending: false,
      });
      rerender({});

      expect(result.current.assetMode).toBe('bitcoin');
      expect(result.current.isToggleDisabled).toBe(true);
    });
  });
});
