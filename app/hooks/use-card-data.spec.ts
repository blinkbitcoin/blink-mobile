import { useQuery } from '@apollo/client/react';
import type { MockedResponse } from '@apollo/client/testing';
import { MockedProvider } from '@apollo/client/testing/react';
import {
  ApplicationStatus,
  CardDocument,
  type CardQuery,
  type CardQueryVariables,
  CardType,
} from '@app/graphql/generated';
import { useCardData } from '@app/hooks/use-card-data';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import React, { type PropsWithChildren } from 'react';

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

  it('returns card data when authenticated', async () => {
    mockUseCardQuery.mockReturnValue({
      data: mockData,
      loading: false,
      error: undefined,
      refetch: jest.fn(),
    });

    const { result } = await renderHook(() => useCardData());

    expect(result.current.card).toEqual(mockCard);
    expect(result.current.cards).toEqual([mockCard]);
    expect(result.current.hasLoaded).toBe(true);
    expect(result.current.loading).toBe(false);
    expect(result.current.error).toBeUndefined();
  });

  it('returns loading state', async () => {
    mockUseCardQuery.mockReturnValue({
      data: undefined,
      loading: true,
      error: undefined,
      refetch: jest.fn(),
    });

    const { result } = await renderHook(() => useCardData());

    expect(result.current.card).toBeUndefined();
    expect(result.current.hasLoaded).toBe(false);
    expect(result.current.loading).toBe(true);
  });

  it('returns error state', async () => {
    const mockError = new Error('Network error');
    mockUseCardQuery.mockReturnValue({
      data: undefined,
      loading: false,
      error: mockError,
      refetch: jest.fn(),
    });

    const { result } = await renderHook(() => useCardData());

    expect(result.current.error).toBe(mockError);
    expect(result.current.hasLoaded).toBe(false);
  });

  it('returns undefined card when data is null', async () => {
    mockUseCardQuery.mockReturnValue({
      data: { me: null },
      loading: false,
      error: undefined,
      refetch: jest.fn(),
    });

    const { result } = await renderHook(() => useCardData());

    expect(result.current.card).toBeUndefined();
    expect(result.current.hasLoaded).toBe(true);
  });

  it('skips query when not authenticated', async () => {
    mockUseIsAuthed.mockReturnValue(false);
    mockUseCardQuery.mockReturnValue({
      data: undefined,
      loading: false,
      error: undefined,
      refetch: jest.fn(),
    });

    await renderHook(() => useCardData());

    expect(mockUseCardQuery).toHaveBeenCalledWith(expect.objectContaining({ skip: true }));
  });

  it('skips the query when the skip option is passed even while authenticated', async () => {
    mockUseIsAuthed.mockReturnValue(true);
    mockUseCardQuery.mockReturnValue({
      data: undefined,
      loading: false,
      error: undefined,
      refetch: jest.fn(),
    });

    await renderHook(() => useCardData({ skip: true }));

    expect(mockUseCardQuery).toHaveBeenCalledWith(expect.objectContaining({ skip: true }));
  });

  it('uses network-only fetch policy', async () => {
    mockUseCardQuery.mockReturnValue({
      data: undefined,
      loading: true,
      error: undefined,
      refetch: jest.fn(),
    });

    await renderHook(() => useCardData());

    expect(mockUseCardQuery).toHaveBeenCalledWith(
      expect.objectContaining({ fetchPolicy: 'network-only' }),
    );
  });

  it('returns refetch function', async () => {
    const mockRefetch = jest.fn();
    mockUseCardQuery.mockReturnValue({
      data: mockData,
      loading: false,
      error: undefined,
      refetch: mockRefetch,
    });

    const { result } = await renderHook(() => useCardData());

    expect(result.current.refetch).toBe(mockRefetch);
  });

  it('returns first card from array', async () => {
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

    const { result } = await renderHook(() => useCardData());

    expect(result.current.card?.id).toBe('card-1');
  });

  it('queries network-only first and cache-first after, unskipped while authenticated', async () => {
    mockUseCardQuery.mockReturnValue({
      data: undefined,
      loading: true,
      refetch: jest.fn(),
    });

    await renderHook(() => useCardData());

    expect(mockUseCardQuery).toHaveBeenCalledWith({
      skip: false,
      fetchPolicy: 'network-only',
      nextFetchPolicy: 'cache-first',
    });
  });

  it('reports no physical card and no application while data is missing', async () => {
    mockUseCardQuery.mockReturnValue({
      data: undefined,
      loading: true,
      refetch: jest.fn(),
    });

    const { result } = await renderHook(() => useCardData());

    expect(result.current.hasPhysicalCard).toBe(false);
    expect(result.current.applicationId).toBeNull();
  });

  it('reports no physical card when every card is virtual', async () => {
    mockUseCardQuery.mockReturnValue({
      data: mockData,
      loading: false,
      refetch: jest.fn(),
    });

    const { result } = await renderHook(() => useCardData());

    expect(result.current.hasPhysicalCard).toBe(false);
  });

  it('reports a physical card when any card is physical, even if it is not the first', async () => {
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

    const { result } = await renderHook(() => useCardData());

    expect(result.current.card?.id).toBe('card-1');
    expect(result.current.hasPhysicalCard).toBe(true);
  });

  it('returns the id of the first approved card application', async () => {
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

    const { result } = await renderHook(() => useCardData());

    expect(result.current.applicationId).toBe('app-approved');
  });

  it('returns a null application id when no application is approved', async () => {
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

    const { result } = await renderHook(() => useCardData());

    expect(result.current.applicationId).toBeNull();
  });

  /** A physical order that failed, or a card canceled since, stays newest first. Home's
   *  Card line and the dashboard it opens both go by the card it hands out. */
  for (const status of ['FAILED', 'CANCELED']) {
    it(`hands Home and the card screens the active card under a newer ${status} row`, async () => {
      const deadPhysical = { ...mockCard, id: 'card-dead', cardType: 'PHYSICAL', status };
      mockUseCardQuery.mockReturnValue({
        data: {
          me: {
            ...mockData.me,
            defaultAccount: {
              ...mockData.me.defaultAccount,
              cards: [deadPhysical, mockCard],
            },
          },
        },
        loading: false,
        error: undefined,
        refetch: jest.fn(),
      });

      const { result } = await renderHook(() => useCardData());

      expect(result.current.usableCard?.id).toBe('card-1');
      expect(result.current.card?.id).toBe('card-1');
      expect(result.current.hasPhysicalCard).toBe(false);
      expect(result.current.pinCard?.id).toBe('card-1');
    });
  }

  it('counts a physical card still on its way and puts the PIN on it', async () => {
    const orderedPhysical = {
      ...mockCard,
      id: 'card-ordered',
      cardType: 'PHYSICAL',
      status: 'NOT_ACTIVATED',
    };
    mockUseCardQuery.mockReturnValue({
      data: {
        me: {
          ...mockData.me,
          defaultAccount: {
            ...mockData.me.defaultAccount,
            cards: [orderedPhysical, mockCard],
          },
        },
      },
      loading: false,
      error: undefined,
      refetch: jest.fn(),
    });

    const { result } = await renderHook(() => useCardData());

    expect(result.current.hasPhysicalCard).toBe(true);
    expect(result.current.pinCard?.id).toBe('card-ordered');
    expect(result.current.usableCard?.id).toBe('card-1');
    expect(result.current.card?.id).toBe('card-1');
  });

  it('hands out the newest card, and no usable one, when none can be used', async () => {
    const canceled = { ...mockCard, id: 'card-canceled', status: 'CANCELED' };
    const failed = { ...mockCard, id: 'card-failed', status: 'FAILED' };
    mockUseCardQuery.mockReturnValue({
      data: {
        me: {
          ...mockData.me,
          defaultAccount: { ...mockData.me.defaultAccount, cards: [canceled, failed] },
        },
      },
      loading: false,
      error: undefined,
      refetch: jest.fn(),
    });

    const { result } = await renderHook(() => useCardData());

    expect(result.current.usableCard).toBeUndefined();
    expect(result.current.card?.id).toBe('card-canceled');
  });
});

describe('useCardData against the Apollo client', () => {
  const cardQueryData = {
    me: {
      __typename: 'User',
      id: 'user-1',
      defaultAccount: {
        __typename: 'ConsumerAccount',
        id: 'acct-1',
        cards: [{ ...mockCard, dailyLimitCents: null, monthlyLimitCents: null }],
        cardConsumerApplications: [],
      },
    },
  };

  const mocks: MockedResponse[] = [
    { request: { query: CardDocument }, result: { data: cardQueryData } },
    { request: { query: CardDocument }, error: new Error('card unavailable') },
  ];

  const wrapper = ({ children }: PropsWithChildren) =>
    React.createElement(MockedProvider, { mocks }, children);

  beforeEach(() => {
    mockUseIsAuthed.mockReturnValue(true);
    mockUseCardQuery.mockImplementation(
      (options: useQuery.Options<CardQuery, CardQueryVariables>) =>
        useQuery<CardQuery, CardQueryVariables>(CardDocument, options),
    );
  });

  it('keeps the last answer and stays loaded when a later lookup fails', async () => {
    const { result } = await renderHook(() => useCardData(), { wrapper });
    await waitFor(() => expect(result.current.hasLoaded).toBe(true));

    await act(async () => {
      await result.current.refetch().catch(() => undefined);
    });

    expect(result.current.error?.message).toBe('card unavailable');
    expect(result.current.hasLoaded).toBe(true);
    expect(result.current.card?.id).toBe('card-1');
  });
});
