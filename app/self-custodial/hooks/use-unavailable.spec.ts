import { useSelfCustodialUnavailable } from '@app/self-custodial/hooks/use-unavailable';
import { type AccountDescriptor, AccountStatus, AccountType } from '@app/types/wallet';
import { renderHook } from '@testing-library/react-native';

let mockNonCustodialEnabled = false;
let mockRemoteConfigReady = true;
let mockHasCustodialAccount = false;
let mockActiveAccount: AccountDescriptor | undefined;
let mockAccounts: AccountDescriptor[] = [];
const mockSetActiveAccountId = jest.fn();

jest.mock('@app/config/feature-flags-context', () => ({
  useFeatureFlags: () => ({
    nonCustodialEnabled: mockNonCustodialEnabled,
    remoteConfigReady: mockRemoteConfigReady,
    /** The console has answered: these cases are about what it said. */
    isNonCustodialFlagSettled: true,
  }),
}));

jest.mock('@app/hooks/use-has-custodial-account', () => ({
  useHasCustodialAccount: () => mockHasCustodialAccount,
}));

jest.mock('@app/hooks/use-account-registry', () => ({
  useAccountRegistry: () => ({
    activeAccount: mockActiveAccount,
    accounts: mockAccounts,
    setActiveAccountId: mockSetActiveAccountId,
  }),
}));

const custodialAccount: AccountDescriptor = {
  id: 'custodial-default',
  type: AccountType.Custodial,
  label: 'Custodial',
  selected: false,
  status: AccountStatus.Available,
};

const selfCustodialAccount: AccountDescriptor = {
  id: 'self-custodial-default',
  type: AccountType.SelfCustodial,
  label: 'Self-custodial',
  selected: true,
  status: AccountStatus.Available,
};

describe('useSelfCustodialUnavailable', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockNonCustodialEnabled = false;
    mockRemoteConfigReady = true;
    mockHasCustodialAccount = false;
    mockActiveAccount = selfCustodialAccount;
    mockAccounts = [selfCustodialAccount];
  });

  it('is true when self-custodial is disabled and the user has no custodial account to fall back to', async () => {
    const { result } = await renderHook(() => useSelfCustodialUnavailable());

    expect(result.current).toBe(true);
    expect(mockSetActiveAccountId).not.toHaveBeenCalled();
  });

  it('is false while self-custodial is still enabled', async () => {
    mockNonCustodialEnabled = true;

    const { result } = await renderHook(() => useSelfCustodialUnavailable());

    expect(result.current).toBe(false);
  });

  it('is false before remote config is ready', async () => {
    mockRemoteConfigReady = false;

    const { result } = await renderHook(() => useSelfCustodialUnavailable());

    expect(result.current).toBe(false);
  });

  it('is false when the active account is custodial', async () => {
    mockActiveAccount = custodialAccount;
    mockAccounts = [custodialAccount];
    mockHasCustodialAccount = true;

    const { result } = await renderHook(() => useSelfCustodialUnavailable());

    expect(result.current).toBe(false);
  });

  it('switches to the custodial account from the registry and reports false when one exists', async () => {
    mockAccounts = [selfCustodialAccount, custodialAccount];
    mockHasCustodialAccount = true;

    const { result } = await renderHook(() => useSelfCustodialUnavailable());

    expect(result.current).toBe(false);
    expect(mockSetActiveAccountId).toHaveBeenCalledWith('custodial-default');
  });
});
