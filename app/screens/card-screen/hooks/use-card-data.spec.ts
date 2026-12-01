import { ApplicationStatus, CardType } from '@app/graphql/generated';
import { useCardData } from '@app/screens/card-screen/hooks/use-card-data';
import { renderHook } from '@testing-library/react-hooks';

const mockUseIsAuthed = jest.fn();
jest.mock('@app/graphql/is-authed-context', () => ({
  useIsAuthed: () => mockUseIsAuthed(),
}));

const mockUseCardQuery = jest.fn();
jest.mock('@app/graphql/generated', () => ({
  ...jest.requireActual('@app/graphql/generated'),
  useCardQuery: (opts: Record<string, unknown>) => mockUseCardQuery(opts),
}));

const mockCard = {
  __typename: 'Card' as const,
  id: 'card-1',
  lastFour: '4242',
  cardType: 'VIRTUAL',
  status: 'ACTIVE',
  createdAt: '2024-01-01T00:00:00Z',
};

const mockData = {
  me: {
    __typename: 'User' as const,
    id: 'user-1',
    defaultAccount: {
      __typename: 'ConsumerAccount' as const,
      id: 'acct-1',
      cards: [mockCard],
    },
  },
};

describe('useCardData', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseIsAuthed.mockReturnValue(true);
  });

  it('returns card data when authenticated', () => {
    mockUseCardQuery.mockReturnValue({
      data: mockData,
      loading: false,
      error: undefined,
      refetch: jest.fn(),
    });

    const { result } = renderHook(() => useCardData());

    expect(result.current.card).toEqual(mockCard);
    expect(result.current.loading).toBe(false);
    expect(result.current.error).toBeUndefined();
  });

  it('returns loading state', () => {
    mockUseCardQuery.mockReturnValue({
      data: undefined,
      loading: true,
      error: undefined,
      refetch: jest.fn(),
    });

    const { result } = renderHook(() => useCardData());

    expect(result.current.card).toBeUndefined();
    expect(result.current.loading).toBe(true);
  });

  it('returns error state', () => {
    const mockError = new Error('Network error');
    mockUseCardQuery.mockReturnValue({
      data: undefined,
      loading: false,
      error: mockError,
      refetch: jest.fn(),
    });

    const { result } = renderHook(() => useCardData());

    expect(result.current.error).toBe(mockError);
  });

  it('returns undefined card when data is null', () => {
    mockUseCardQuery.mockReturnValue({
      data: { me: null },
      loading: false,
      error: undefined,
      refetch: jest.fn(),
    });

    const { result } = renderHook(() => useCardData());

    expect(result.current.card).toBeUndefined();
  });

  it('skips query when not authenticated', () => {
    mockUseIsAuthed.mockReturnValue(false);
    mockUseCardQuery.mockReturnValue({
      data: undefined,
      loading: false,
      error: undefined,
      refetch: jest.fn(),
    });

    renderHook(() => useCardData());

    expect(mockUseCardQuery).toHaveBeenCalledWith(expect.objectContaining({ skip: true }));
  });

  it('skips the query when the skip option is passed even while authenticated', () => {
    mockUseIsAuthed.mockReturnValue(true);
    mockUseCardQuery.mockReturnValue({
      data: undefined,
      loading: false,
      error: undefined,
      refetch: jest.fn(),
    });

    renderHook(() => useCardData({ skip: true }));

    expect(mockUseCardQuery).toHaveBeenCalledWith(expect.objectContaining({ skip: true }));
  });

  it('uses network-only fetch policy', () => {
    mockUseCardQuery.mockReturnValue({
      data: undefined,
      loading: true,
      error: undefined,
      refetch: jest.fn(),
    });

    renderHook(() => useCardData());

    expect(mockUseCardQuery).toHaveBeenCalledWith(
      expect.objectContaining({ fetchPolicy: 'network-only' }),
    );
  });

  it('returns refetch function', () => {
    const mockRefetch = jest.fn();
    mockUseCardQuery.mockReturnValue({
      data: mockData,
      loading: false,
      error: undefined,
      refetch: mockRefetch,
    });

    const { result } = renderHook(() => useCardData());

    expect(result.current.refetch).toBe(mockRefetch);
  });

  it('returns first card from array', () => {
    const secondCard = { ...mockCard, id: 'card-2', lastFour: '9999' };
    mockUseCardQuery.mockReturnValue({
      data: {
        me: {
          ...mockData.me,
          defaultAccount: {
            ...mockData.me.defaultAccount,
            cards: [mockCard, secondCard],
          },
        },
      },
      loading: false,
      error: undefined,
      refetch: jest.fn(),
    });

    const { result } = renderHook(() => useCardData());

    expect(result.current.card?.id).toBe('card-1');
  });

  it('queries network-only first and cache-first after, unskipped while authenticated', () => {
    mockUseCardQuery.mockReturnValue({
      data: undefined,
      loading: true,
      refetch: jest.fn(),
    });

    renderHook(() => useCardData());

    expect(mockUseCardQuery).toHaveBeenCalledWith({
      skip: false,
      fetchPolicy: 'network-only',
      nextFetchPolicy: 'cache-first',
    });
  });

  it('reports no physical card and no application while data is missing', () => {
    mockUseCardQuery.mockReturnValue({
      data: undefined,
      loading: true,
      refetch: jest.fn(),
    });

    const { result } = renderHook(() => useCardData());

    expect(result.current.hasPhysicalCard).toBe(false);
    expect(result.current.applicationId).toBeNull();
  });

  it('reports no physical card when every card is virtual', () => {
    mockUseCardQuery.mockReturnValue({
      data: mockData,
      loading: false,
      refetch: jest.fn(),
    });

    const { result } = renderHook(() => useCardData());

    expect(result.current.hasPhysicalCard).toBe(false);
  });

  it('reports a physical card when any card is physical, even if it is not the first', () => {
    const physicalCard = { ...mockCard, id: 'card-2', cardType: CardType.Physical };
    mockUseCardQuery.mockReturnValue({
      data: {
        me: {
          ...mockData.me,
          defaultAccount: {
            ...mockData.me.defaultAccount,
            cards: [mockCard, physicalCard],
          },
        },
      },
      loading: false,
      refetch: jest.fn(),
    });

    const { result } = renderHook(() => useCardData());

    expect(result.current.card?.id).toBe('card-1');
    expect(result.current.hasPhysicalCard).toBe(true);
  });

  it('returns the id of the first approved card application', () => {
    mockUseCardQuery.mockReturnValue({
      data: {
        me: {
          ...mockData.me,
          defaultAccount: {
            ...mockData.me.defaultAccount,
            cardConsumerApplications: [
              { id: 'app-pending', applicationStatus: ApplicationStatus.Pending },
              { id: 'app-approved', applicationStatus: ApplicationStatus.Approved },
              { id: 'app-approved-2', applicationStatus: ApplicationStatus.Approved },
            ],
          },
        },
      },
      loading: false,
      refetch: jest.fn(),
    });

    const { result } = renderHook(() => useCardData());

    expect(result.current.applicationId).toBe('app-approved');
  });

  it('returns a null application id when no application is approved', () => {
    mockUseCardQuery.mockReturnValue({
      data: {
        me: {
          ...mockData.me,
          defaultAccount: {
            ...mockData.me.defaultAccount,
            cardConsumerApplications: [
              { id: 'app-denied', applicationStatus: ApplicationStatus.Denied },
            ],
          },
        },
      },
      loading: false,
      refetch: jest.fn(),
    });

    const { result } = renderHook(() => useCardData());

    expect(result.current.applicationId).toBeNull();
  });
});
