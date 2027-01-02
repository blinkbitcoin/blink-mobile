import { useSelfCustodialRollback } from '@app/self-custodial/hooks/use-rollback';

import { AccountStatus, AccountType } from '@app/types/wallet';
import { renderHook } from '@testing-library/react-native';

let mockNonCustodialEnabled = true;
let mockRemoteConfigReady = true;
let mockIsNonCustodialFlagSettled = true;
let mockHasCustodialAccount = true;
let mockBlinkAuthToken = '';

jest.mock('@app/config/feature-flags-context', () => ({
  useFeatureFlags: () => ({
    nonCustodialEnabled: mockNonCustodialEnabled,
    remoteConfigReady: mockRemoteConfigReady,
    isNonCustodialFlagSettled: mockIsNonCustodialFlagSettled,
  }),
}));

jest.mock('@app/hooks/use-has-custodial-account', () => ({
  useHasCustodialAccount: () => mockHasCustodialAccount,
}));

jest.mock('@app/store/persistent-state', () => ({
  usePersistentStateContext: () => ({
    persistentState: { blinkAuthToken: mockBlinkAuthToken },
  }),
}));

const custodialAccount = {
  id: 'custodial-default',
  type: AccountType.Custodial,
  label: 'Custodial',
  selected: false,
  status: AccountStatus.Available,
};
const selfCustodialAccount = {
  id: 'self-custodial-default',
  type: AccountType.SelfCustodial,
  label: 'Self-custodial',
  selected: true,
  status: AccountStatus.Available,
};

describe('useSelfCustodialRollback', () => {
  const mockSetActiveAccountId = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    mockNonCustodialEnabled = true;
    mockRemoteConfigReady = true;
    mockIsNonCustodialFlagSettled = true;
    mockHasCustodialAccount = true;
    mockBlinkAuthToken = 'auth-token';
  });

  it('does not roll back while the console has not answered', async () => {
    mockIsNonCustodialFlagSettled = false;

    await renderHook(() =>
      useSelfCustodialRollback({
        activeAccount: selfCustodialAccount,
        accounts: [custodialAccount, selfCustodialAccount],
        setActiveAccountId: mockSetActiveAccountId,
      }),
    );

    expect(mockSetActiveAccountId).not.toHaveBeenCalled();
  });

  it('does not roll back while the console has not answered, whatever the raw flag says', async () => {
    mockIsNonCustodialFlagSettled = false;
    mockNonCustodialEnabled = false;

    await renderHook(() =>
      useSelfCustodialRollback({
        activeAccount: selfCustodialAccount,
        accounts: [custodialAccount, selfCustodialAccount],
        setActiveAccountId: mockSetActiveAccountId,
      }),
    );

    expect(mockSetActiveAccountId).not.toHaveBeenCalled();
  });

  it('rolls back when flag disabled and active is self-custodial', async () => {
    mockNonCustodialEnabled = false;

    await renderHook(() =>
      useSelfCustodialRollback({
        activeAccount: selfCustodialAccount,
        accounts: [custodialAccount, selfCustodialAccount],
        setActiveAccountId: mockSetActiveAccountId,
      }),
    );

    expect(mockSetActiveAccountId).toHaveBeenCalledWith('custodial-default');
  });

  it('does not roll back when flag is enabled', async () => {
    mockNonCustodialEnabled = true;

    await renderHook(() =>
      useSelfCustodialRollback({
        activeAccount: selfCustodialAccount,
        accounts: [custodialAccount, selfCustodialAccount],
        setActiveAccountId: mockSetActiveAccountId,
      }),
    );

    expect(mockSetActiveAccountId).not.toHaveBeenCalled();
  });

  it('does not roll back when active account is custodial', async () => {
    mockNonCustodialEnabled = false;

    await renderHook(() =>
      useSelfCustodialRollback({
        activeAccount: custodialAccount,
        accounts: [custodialAccount],
        setActiveAccountId: mockSetActiveAccountId,
      }),
    );

    expect(mockSetActiveAccountId).not.toHaveBeenCalled();
  });

  it('does not roll back when no custodial fallback exists', async () => {
    mockNonCustodialEnabled = false;

    await renderHook(() =>
      useSelfCustodialRollback({
        activeAccount: selfCustodialAccount,
        accounts: [selfCustodialAccount],
        setActiveAccountId: mockSetActiveAccountId,
      }),
    );

    expect(mockSetActiveAccountId).not.toHaveBeenCalled();
  });

  it('re-fires rollback on off→on→off flag toggle', async () => {
    mockNonCustodialEnabled = false;

    const { rerender } = await renderHook(() =>
      useSelfCustodialRollback({
        activeAccount: selfCustodialAccount,
        accounts: [custodialAccount, selfCustodialAccount],
        setActiveAccountId: mockSetActiveAccountId,
      }),
    );

    expect(mockSetActiveAccountId).toHaveBeenCalledTimes(1);
    mockSetActiveAccountId.mockClear();

    mockNonCustodialEnabled = true;
    await rerender({});

    expect(mockSetActiveAccountId).not.toHaveBeenCalled();

    mockNonCustodialEnabled = false;
    await rerender({});

    expect(mockSetActiveAccountId).toHaveBeenCalledWith('custodial-default');
  });

  describe('cold-start race', () => {
    it('does not roll back while remoteConfigReady is false, even with the default flag value', async () => {
      mockRemoteConfigReady = false;
      mockNonCustodialEnabled = false;

      await renderHook(() =>
        useSelfCustodialRollback({
          activeAccount: selfCustodialAccount,
          accounts: [custodialAccount, selfCustodialAccount],
          setActiveAccountId: mockSetActiveAccountId,
        }),
      );

      expect(mockSetActiveAccountId).not.toHaveBeenCalled();
    });

    it('does not roll back when remote config arrives with the flag enabled', async () => {
      mockRemoteConfigReady = false;
      mockNonCustodialEnabled = false;

      const { rerender } = await renderHook(() =>
        useSelfCustodialRollback({
          activeAccount: selfCustodialAccount,
          accounts: [custodialAccount, selfCustodialAccount],
          setActiveAccountId: mockSetActiveAccountId,
        }),
      );

      expect(mockSetActiveAccountId).not.toHaveBeenCalled();

      mockRemoteConfigReady = true;
      mockNonCustodialEnabled = true;
      await rerender({});

      expect(mockSetActiveAccountId).not.toHaveBeenCalled();
    });

    it('rolls back exactly once when remote config arrives with the flag disabled', async () => {
      mockRemoteConfigReady = false;
      mockNonCustodialEnabled = false;

      const { rerender } = await renderHook(() =>
        useSelfCustodialRollback({
          activeAccount: selfCustodialAccount,
          accounts: [custodialAccount, selfCustodialAccount],
          setActiveAccountId: mockSetActiveAccountId,
        }),
      );

      expect(mockSetActiveAccountId).not.toHaveBeenCalled();

      mockRemoteConfigReady = true;
      await rerender({});

      expect(mockSetActiveAccountId).toHaveBeenCalledTimes(1);
      expect(mockSetActiveAccountId).toHaveBeenCalledWith('custodial-default');
    });
  });

  describe('shouldShowUnavailable matrix', () => {
    type AnyAccount = typeof selfCustodialAccount | typeof custodialAccount;
    const renderWith = async (overrides: { activeAccount?: AnyAccount; accounts?: AnyAccount[] }) =>
      await renderHook(() =>
        useSelfCustodialRollback({
          activeAccount: overrides.activeAccount ?? selfCustodialAccount,
          accounts: overrides.accounts ?? [selfCustodialAccount],
          setActiveAccountId: mockSetActiveAccountId,
        }),
      );

    it('flag=disabled, active=self-custodial, no custodial available → true (locks user out)', async () => {
      mockNonCustodialEnabled = false;
      mockHasCustodialAccount = false;

      const { result } = await renderWith({ accounts: [selfCustodialAccount] });

      expect(result.current.shouldShowUnavailable).toBe(true);
    });

    it('does not lock the user out while the console has not answered', async () => {
      mockIsNonCustodialFlagSettled = false;
      mockHasCustodialAccount = false;

      const { result } = await renderWith({ accounts: [selfCustodialAccount] });

      expect(result.current.shouldShowUnavailable).toBe(false);
    });

    it('does not lock the user out while the console has not answered, whatever the raw flag says', async () => {
      mockIsNonCustodialFlagSettled = false;
      mockNonCustodialEnabled = false;
      mockHasCustodialAccount = false;

      const { result } = await renderWith({ accounts: [selfCustodialAccount] });

      expect(result.current.shouldShowUnavailable).toBe(false);
    });

    it('flag=disabled, active=self-custodial, custodial available → false (rollback handles it)', async () => {
      mockNonCustodialEnabled = false;
      mockHasCustodialAccount = true;

      const { result } = await renderWith({
        accounts: [custodialAccount, selfCustodialAccount],
      });

      expect(result.current.shouldShowUnavailable).toBe(false);
    });

    it('flag=enabled → false regardless of custodial fallback', async () => {
      mockNonCustodialEnabled = true;
      mockHasCustodialAccount = false;

      const { result } = await renderWith({ accounts: [selfCustodialAccount] });

      expect(result.current.shouldShowUnavailable).toBe(false);
    });

    it('active account is custodial → false', async () => {
      mockNonCustodialEnabled = false;
      mockHasCustodialAccount = true;

      const { result } = await renderWith({
        activeAccount: custodialAccount,
        accounts: [custodialAccount],
      });

      expect(result.current.shouldShowUnavailable).toBe(false);
    });

    it('remote config not ready yet → false (avoid lockout flap during boot)', async () => {
      mockRemoteConfigReady = false;
      mockNonCustodialEnabled = false;
      mockHasCustodialAccount = false;

      const { result } = await renderWith({ accounts: [selfCustodialAccount] });

      expect(result.current.shouldShowUnavailable).toBe(false);
    });

    it('transitions false → true on remote config arrival without flap', async () => {
      mockRemoteConfigReady = false;
      mockNonCustodialEnabled = false;
      mockHasCustodialAccount = false;

      const { result, rerender } = await renderHook(() =>
        useSelfCustodialRollback({
          activeAccount: selfCustodialAccount,
          accounts: [selfCustodialAccount],
          setActiveAccountId: mockSetActiveAccountId,
        }),
      );

      expect(result.current.shouldShowUnavailable).toBe(false);

      mockRemoteConfigReady = true;
      await rerender({});

      expect(result.current.shouldShowUnavailable).toBe(true);
    });
  });
});
