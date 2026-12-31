import { useOwnUsername } from '@app/hooks/use-own-username';
import { AccountType } from '@app/types/wallet';
import { renderHook } from '@testing-library/react-native';

let mockAccountType: AccountType | undefined;
jest.mock('@app/hooks/use-account-registry', () => ({
  useAccountRegistry: () => ({
    activeAccount: mockAccountType ? { type: mockAccountType } : undefined,
  }),
}));

let mockLightningAddress: string | null;
jest.mock('@app/self-custodial/providers/wallet', () => ({
  useSelfCustodialWallet: () => ({ lightningAddress: mockLightningAddress }),
}));

let mockUsername: string | null;
const mockUsernamesQuery = jest.fn();
jest.mock('@app/graphql/generated', () => ({
  useGetUsernamesQuery: (options: { skip?: boolean }) => {
    mockUsernamesQuery(options);
    return { data: options.skip ? undefined : { me: { username: mockUsername } } };
  },
}));

describe('useOwnUsername', () => {
  beforeEach(() => {
    mockAccountType = AccountType.Custodial;
    mockLightningAddress = 'carol@blink.sv';
    mockUsername = 'bob';
    mockUsernamesQuery.mockClear();
  });

  it('returns the custodial username', async () => {
    const { result } = await renderHook(() => useOwnUsername());

    expect(result.current).toBe('bob');
  });

  it('returns null for a custodial account without a username', async () => {
    mockUsername = null;
    const { result } = await renderHook(() => useOwnUsername());

    expect(result.current).toBeNull();
  });

  it('takes a self-custodial username from its lightning address, never the custodial one', async () => {
    mockAccountType = AccountType.SelfCustodial;
    const { result } = await renderHook(() => useOwnUsername());

    expect(result.current).toBe('carol');
    expect(mockUsernamesQuery).toHaveBeenLastCalledWith(expect.objectContaining({ skip: true }));
  });

  it('returns null for a self-custodial account without a lightning address', async () => {
    mockAccountType = AccountType.SelfCustodial;
    mockLightningAddress = null;
    const { result } = await renderHook(() => useOwnUsername());

    expect(result.current).toBeNull();
  });
});
