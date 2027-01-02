import { useHasTransactions } from '@app/screens/account-migration/hooks/use-has-transactions';
import { renderHook } from '@testing-library/react-native';

const mockUseMigrationTransactionsPresenceQuery = jest.fn();

jest.mock('@app/graphql/generated', () => ({
  ...jest.requireActual('@app/graphql/generated'),
  useMigrationTransactionsPresenceQuery: () => mockUseMigrationTransactionsPresenceQuery(),
}));

jest.mock('@app/graphql/is-authed-context', () => ({
  ...jest.requireActual('@app/graphql/is-authed-context'),
  useIsAuthed: () => true,
}));

const presence = (edges: { cursor: string }[]) => ({
  loading: false,
  data: { me: { defaultAccount: { transactions: { edges } } } },
});

describe('useHasTransactions', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('reports history when the account has at least one transaction', async () => {
    mockUseMigrationTransactionsPresenceQuery.mockReturnValue(presence([{ cursor: 'tx-1' }]));

    const { result } = await renderHook(() => useHasTransactions());

    expect(result.current).toEqual({ hasTransactions: true, loading: false });
  });

  it('reports no history for an account without transactions', async () => {
    mockUseMigrationTransactionsPresenceQuery.mockReturnValue(presence([]));

    const { result } = await renderHook(() => useHasTransactions());

    expect(result.current).toEqual({ hasTransactions: false, loading: false });
  });

  it('reports no history while the data is unavailable', async () => {
    mockUseMigrationTransactionsPresenceQuery.mockReturnValue({
      loading: true,
      data: undefined,
    });

    const { result } = await renderHook(() => useHasTransactions());

    expect(result.current).toEqual({ hasTransactions: false, loading: true });
  });
});
