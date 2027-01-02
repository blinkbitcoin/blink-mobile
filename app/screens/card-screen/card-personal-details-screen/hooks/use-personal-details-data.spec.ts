import { OnboardingStatus } from '@app/graphql/generated';
import { usePersonalDetailsData } from '@app/screens/card-screen/card-personal-details-screen/hooks/use-personal-details-data';
import { renderHook } from '@testing-library/react-native';

const mockUseQuery = jest.fn();
const mockIsAuthed = jest.fn();
const mockToastShow = jest.fn();
const mockLL = { tag: 'LL' };

jest.mock('@app/graphql/generated', () => ({
  ...jest.requireActual('@app/graphql/generated'),
  usePersonalDetailsQuery: (options: unknown) => mockUseQuery(options),
}));

jest.mock('@app/graphql/is-authed-context', () => ({
  useIsAuthed: () => mockIsAuthed(),
}));

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({ LL: mockLL }),
}));

jest.mock('@app/utils/toast', () => ({
  toastShow: (...args: readonly unknown[]) => mockToastShow(...args),
}));

const shippingAddress = {
  firstName: 'Satoshi',
  lastName: 'Nakamoto',
  line1: '1 Main St',
  line2: null,
  city: 'San Salvador',
  region: 'SS',
  postalCode: '1101',
  country: 'El Salvador',
  countryCode: 'SV',
};

const fullData = {
  me: {
    id: 'user-1',
    phone: '+50370000000',
    email: { address: 'satoshi@example.com' },
    defaultAccount: {
      id: 'account-1',
      firstName: 'Satoshi',
      lastName: 'Nakamoto',
      onboardingStatus: OnboardingStatus.Approved,
      cards: [{ id: 'card-1', shippingAddress }],
    },
  },
};

const queryResult = (overrides: Record<string, unknown> = {}) => ({
  data: undefined,
  loading: false,
  error: undefined,
  ...overrides,
});

describe('usePersonalDetailsData', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockIsAuthed.mockReturnValue(true);
    mockUseQuery.mockReturnValue(queryResult({ data: fullData }));
  });

  it('queries from the network first, then the cache, when authed', async () => {
    await renderHook(() => usePersonalDetailsData());

    expect(mockUseQuery).toHaveBeenCalledWith({
      skip: false,
      fetchPolicy: 'network-only',
      nextFetchPolicy: 'cache-first',
    });
  });

  it('skips the query when not authed', async () => {
    mockIsAuthed.mockReturnValue(false);

    await renderHook(() => usePersonalDetailsData());

    expect(mockUseQuery).toHaveBeenCalledWith(expect.objectContaining({ skip: true }));
  });

  it("maps the account, contact details and first card's shipping address", async () => {
    const { result } = await renderHook(() => usePersonalDetailsData());

    expect(result.current).toEqual({
      firstName: 'Satoshi',
      lastName: 'Nakamoto',
      fullName: 'Satoshi Nakamoto',
      onboardingStatus: OnboardingStatus.Approved,
      email: 'satoshi@example.com',
      phone: '+50370000000',
      shippingAddress,
      cardId: 'card-1',
      loading: false,
      error: undefined,
    });
  });

  it('returns empty defaults while there is no data yet', async () => {
    mockUseQuery.mockReturnValue(queryResult({ loading: true }));

    const { result } = await renderHook(() => usePersonalDetailsData());

    expect(result.current).toEqual({
      firstName: '',
      lastName: '',
      fullName: '',
      onboardingStatus: null,
      email: '',
      phone: '',
      shippingAddress: null,
      cardId: undefined,
      loading: true,
      error: undefined,
    });
  });

  it('returns empty defaults when the account and contact fields are missing', async () => {
    mockUseQuery.mockReturnValue(
      queryResult({
        data: {
          me: {
            id: 'user-1',
            phone: null,
            email: null,
            defaultAccount: {
              id: 'account-1',
              firstName: null,
              lastName: null,
              onboardingStatus: null,
              cards: [],
            },
          },
        },
      }),
    );

    const { result } = await renderHook(() => usePersonalDetailsData());

    expect(result.current).toMatchObject({
      firstName: '',
      lastName: '',
      fullName: '',
      onboardingStatus: null,
      email: '',
      phone: '',
      shippingAddress: null,
    });
  });

  it('has no shipping address when the account has no cards list', async () => {
    mockUseQuery.mockReturnValue(
      queryResult({
        data: {
          me: {
            ...fullData.me,
            defaultAccount: { ...fullData.me.defaultAccount, cards: undefined },
          },
        },
      }),
    );

    const { result } = await renderHook(() => usePersonalDetailsData());

    expect(result.current.shippingAddress).toBeNull();
  });

  it('has no shipping address when the first card carries none', async () => {
    mockUseQuery.mockReturnValue(
      queryResult({
        data: {
          me: {
            ...fullData.me,
            defaultAccount: {
              ...fullData.me.defaultAccount,
              cards: [{ id: 'card-1', shippingAddress: null }],
            },
          },
        },
      }),
    );

    const { result } = await renderHook(() => usePersonalDetailsData());

    expect(result.current.shippingAddress).toBeNull();
  });

  it('builds the full name from whichever name parts exist', async () => {
    mockUseQuery.mockReturnValue(
      queryResult({
        data: {
          me: {
            ...fullData.me,
            defaultAccount: { ...fullData.me.defaultAccount, firstName: null },
          },
        },
      }),
    );

    const { result } = await renderHook(() => usePersonalDetailsData());

    expect(result.current.fullName).toBe('Nakamoto');
  });

  it('shows a warning toast with the error message when the query fails', async () => {
    const error = new Error('Network down');
    mockUseQuery.mockReturnValue(queryResult({ error }));

    const { result } = await renderHook(() => usePersonalDetailsData());

    expect(mockToastShow).toHaveBeenCalledTimes(1);
    expect(mockToastShow).toHaveBeenCalledWith({
      message: 'Network down',
      type: 'warning',
      LL: mockLL,
    });
    expect(result.current.error).toBe(error);
  });

  it('shows no toast when the query succeeds', async () => {
    await renderHook(() => usePersonalDetailsData());

    expect(mockToastShow).not.toHaveBeenCalled();
  });

  it('does not toast the same error again on a re-render', async () => {
    const error = new Error('Network down');
    mockUseQuery.mockReturnValue(queryResult({ error }));

    const { rerender } = await renderHook(() => usePersonalDetailsData());
    await rerender(undefined);

    expect(mockToastShow).toHaveBeenCalledTimes(1);
  });

  /** The cardholder the KYC details are read from is the one behind the card on file. */
  it('names the card on file', async () => {
    const { result } = await renderHook(() => usePersonalDetailsData());

    expect(result.current.cardId).toBe('card-1');
  });

  it('names no card for a member without one', async () => {
    mockUseQuery.mockReturnValue(
      queryResult({
        data: {
          me: { ...fullData.me, defaultAccount: { ...fullData.me.defaultAccount, cards: [] } },
        },
      }),
    );

    const { result } = await renderHook(() => usePersonalDetailsData());

    expect(result.current.cardId).toBeUndefined();
  });
});
