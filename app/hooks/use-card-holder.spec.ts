import { useCardHolder } from '@app/hooks/use-card-holder';
import { renderHook } from '@testing-library/react-native';

const mockUseCardHolderQuery = jest.fn();
jest.mock('@app/graphql/generated', () => ({
  ...jest.requireActual('@app/graphql/generated'),
  useCardHolderQuery: (opts: Record<string, unknown>) => mockUseCardHolderQuery(opts),
}));

describe('useCardHolder', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('returns first name, last name, and full name when data is available', async () => {
    mockUseCardHolderQuery.mockReturnValue({
      data: {
        cardHolder: {
          firstName: 'Satoshi',
          lastName: 'Nakamoto',
        },
      },
      loading: false,
    });

    const { result } = await renderHook(() => useCardHolder('card-123'));

    expect(result.current.firstName).toBe('Satoshi');
    expect(result.current.lastName).toBe('Nakamoto');
    expect(result.current.fullName).toBe('Satoshi Nakamoto');
    expect(result.current.loading).toBe(false);
  });

  it('returns empty strings when data is undefined', async () => {
    mockUseCardHolderQuery.mockReturnValue({
      data: undefined,
      loading: false,
    });

    const { result } = await renderHook(() => useCardHolder('card-123'));

    expect(result.current.firstName).toBe('');
    expect(result.current.lastName).toBe('');
    expect(result.current.fullName).toBe('');
  });

  it('returns loading true while query is in progress', async () => {
    mockUseCardHolderQuery.mockReturnValue({
      data: undefined,
      loading: true,
    });

    const { result } = await renderHook(() => useCardHolder('card-123'));

    expect(result.current.loading).toBe(true);
  });

  it('skips query when cardId is undefined', async () => {
    mockUseCardHolderQuery.mockReturnValue({
      data: undefined,
      loading: false,
    });

    await renderHook(() => useCardHolder(undefined));

    expect(mockUseCardHolderQuery).toHaveBeenCalledWith(
      expect.objectContaining({
        variables: { cardId: '' },
        skip: true,
      }),
    );
  });

  it('does not skip query when cardId is provided', async () => {
    mockUseCardHolderQuery.mockReturnValue({
      data: undefined,
      loading: false,
    });

    await renderHook(() => useCardHolder('card-123'));

    expect(mockUseCardHolderQuery).toHaveBeenCalledWith(
      expect.objectContaining({
        variables: { cardId: 'card-123' },
        skip: false,
      }),
    );
  });

  it('uses cache-first fetch policy', async () => {
    mockUseCardHolderQuery.mockReturnValue({
      data: undefined,
      loading: false,
    });

    await renderHook(() => useCardHolder('card-123'));

    expect(mockUseCardHolderQuery).toHaveBeenCalledWith(
      expect.objectContaining({
        fetchPolicy: 'cache-first',
      }),
    );
  });

  it('returns empty fullName when only firstName is available', async () => {
    mockUseCardHolderQuery.mockReturnValue({
      data: {
        cardHolder: {
          firstName: 'Satoshi',
          lastName: null,
        },
      },
      loading: false,
    });

    const { result } = await renderHook(() => useCardHolder('card-123'));

    expect(result.current.firstName).toBe('Satoshi');
    expect(result.current.lastName).toBe('');
    expect(result.current.fullName).toBe('');
  });

  it('returns empty fullName when only lastName is available', async () => {
    mockUseCardHolderQuery.mockReturnValue({
      data: {
        cardHolder: {
          firstName: null,
          lastName: 'Nakamoto',
        },
      },
      loading: false,
    });

    const { result } = await renderHook(() => useCardHolder('card-123'));

    expect(result.current.firstName).toBe('');
    expect(result.current.lastName).toBe('Nakamoto');
    expect(result.current.fullName).toBe('');
  });
});
