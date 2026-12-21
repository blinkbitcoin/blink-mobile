import { useActiveApiKeys } from '@app/screens/account-migration/hooks/use-active-api-keys';
import { renderHook } from '@testing-library/react-native';

const mockUseMigrationApiKeysQuery = jest.fn();

jest.mock('@app/graphql/generated', () => ({
  ...jest.requireActual('@app/graphql/generated'),
  useMigrationApiKeysQuery: () => mockUseMigrationApiKeysQuery(),
}));

jest.mock('@app/graphql/is-authed-context', () => ({
  ...jest.requireActual('@app/graphql/is-authed-context'),
  useIsAuthed: () => true,
}));

type ApiKeyStub = { id: string; revoked: boolean; expired: boolean };

const queryResult = (
  apiKeys: ApiKeyStub[] | undefined,
  loading = false,
  error: Error | undefined = undefined,
) => ({
  data: apiKeys === undefined ? undefined : { me: { id: 'me-1', apiKeys } },
  loading,
  error,
  refetch: jest.fn(),
});

describe('useActiveApiKeys', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('reports active keys when at least one is neither revoked nor expired', async () => {
    mockUseMigrationApiKeysQuery.mockReturnValue(
      queryResult([
        { id: '1', revoked: true, expired: false },
        { id: '2', revoked: false, expired: false },
      ]),
    );

    const { result } = await renderHook(() => useActiveApiKeys());

    expect(result.current.hasActiveApiKeys).toBe(true);
    expect(result.current.loading).toBe(false);
  });

  it('reports no active keys when all are revoked or expired', async () => {
    mockUseMigrationApiKeysQuery.mockReturnValue(
      queryResult([
        { id: '1', revoked: true, expired: false },
        { id: '2', revoked: false, expired: true },
      ]),
    );

    const { result } = await renderHook(() => useActiveApiKeys());

    expect(result.current.hasActiveApiKeys).toBe(false);
  });

  it('reports no active keys when the account has none', async () => {
    mockUseMigrationApiKeysQuery.mockReturnValue(queryResult([]));

    const { result } = await renderHook(() => useActiveApiKeys());

    expect(result.current.hasActiveApiKeys).toBe(false);
  });

  it('reports no active keys and stays loading while the query is in flight', async () => {
    mockUseMigrationApiKeysQuery.mockReturnValue(queryResult(undefined, true));

    const { result } = await renderHook(() => useActiveApiKeys());

    expect(result.current.hasActiveApiKeys).toBe(false);
    expect(result.current.loading).toBe(true);
    expect(result.current.isReady).toBe(false);
    expect(result.current.hasError).toBe(false);
  });

  it('is ready once the query settles with data', async () => {
    mockUseMigrationApiKeysQuery.mockReturnValue(queryResult([]));

    const { result } = await renderHook(() => useActiveApiKeys());

    expect(result.current.isReady).toBe(true);
    expect(result.current.hasError).toBe(false);
  });

  it('flags an error and never reports ready when the query fails', async () => {
    mockUseMigrationApiKeysQuery.mockReturnValue(
      queryResult(undefined, false, new Error('network')),
    );

    const { result } = await renderHook(() => useActiveApiKeys());

    expect(result.current.hasError).toBe(true);
    expect(result.current.isReady).toBe(false);
    expect(result.current.hasActiveApiKeys).toBe(false);
  });

  it("exposes the query's refetch for a manual retry", async () => {
    mockUseMigrationApiKeysQuery.mockReturnValue(queryResult([]));

    const { result } = await renderHook(() => useActiveApiKeys());

    expect(typeof result.current.refetch).toBe('function');
  });
});
