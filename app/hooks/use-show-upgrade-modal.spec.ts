import { useAutoShowUpgradeModal } from '@app/hooks/use-show-upgrade-modal';
import { act, renderHook } from '@testing-library/react-native';

const mockClient = { name: 'apollo-client' };
const mockSetLastShownAt = jest.fn();
const mockLastShownQuery = jest.fn();
const mockSessionCountQuery = jest.fn();
let mockShowAtSession = 1;

jest.mock('@apollo/client/react', () => ({
  useApolloClient: () => mockClient,
}));

jest.mock('@app/graphql/generated', () => ({
  useUpgradeModalLastShownAtQuery: (...args: unknown[]) => mockLastShownQuery(...args),
  useDeviceSessionCountQuery: (...args: unknown[]) => mockSessionCountQuery(...args),
}));

jest.mock('@app/graphql/client-only-query', () => ({
  setUpgradeModalLastShownAt: (...args: unknown[]) => mockSetLastShownAt(...args),
}));

jest.mock('@app/config/feature-flags-context', () => ({
  useRemoteConfig: () => ({ upgradeModalShowAtSessionNumber: mockShowAtSession }),
}));

const NOW = new Date('2026-06-15T12:00:00.000Z');
const DAY_MS = 24 * 60 * 60 * 1000;
const daysAgo = (days: number) => new Date(NOW.getTime() - days * DAY_MS).toISOString();

const givenQueries = ({
  lastShownAt,
  sessions,
}: {
  lastShownAt?: string | null;
  sessions?: number;
}) => {
  mockLastShownQuery.mockReturnValue({
    data: lastShownAt === undefined ? undefined : { upgradeModalLastShownAt: lastShownAt },
  });
  mockSessionCountQuery.mockReturnValue({
    data: sessions === undefined ? undefined : { deviceSessionCount: sessions },
  });
};

describe('useAutoShowUpgradeModal', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers({ now: NOW });
    mockShowAtSession = 1;
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('queries the last-shown date from the cache and the session count', async () => {
    givenQueries({ lastShownAt: null, sessions: 3 });

    await renderHook(() => useAutoShowUpgradeModal());

    expect(mockLastShownQuery).toHaveBeenCalledWith({
      fetchPolicy: 'cache-first',
      skip: false,
    });
    expect(mockSessionCountQuery).toHaveBeenCalledWith({ skip: false });
  });

  it('can show when it was never shown and enough sessions have passed', async () => {
    givenQueries({ lastShownAt: null, sessions: 1 });

    const { result } = await renderHook(() => useAutoShowUpgradeModal());

    expect(result.current.canShowUpgradeModal).toBe(true);
    expect(result.current.lastShownUpgradeModalAt).toBeNull();
  });

  it('cannot show before the remote-configured session number is reached', async () => {
    mockShowAtSession = 5;
    givenQueries({ lastShownAt: null, sessions: 4 });

    const { result } = await renderHook(() => useAutoShowUpgradeModal());

    expect(result.current.canShowUpgradeModal).toBe(false);
  });

  it('treats missing query data as zero sessions and never shown', async () => {
    givenQueries({});

    const { result } = await renderHook(() => useAutoShowUpgradeModal());

    expect(result.current.canShowUpgradeModal).toBe(false);
    expect(result.current.lastShownUpgradeModalAt).toBeNull();
  });

  it('holds back within the default seven-day cooldown', async () => {
    givenQueries({ lastShownAt: daysAgo(6), sessions: 10 });

    const { result } = await renderHook(() => useAutoShowUpgradeModal());

    expect(result.current.canShowUpgradeModal).toBe(false);
    expect(result.current.lastShownUpgradeModalAt).toBe(daysAgo(6));
  });

  it('can show again once exactly seven days have passed', async () => {
    givenQueries({ lastShownAt: daysAgo(7), sessions: 10 });

    const { result } = await renderHook(() => useAutoShowUpgradeModal());

    expect(result.current.canShowUpgradeModal).toBe(true);
  });

  it('honours a custom cooldown', async () => {
    givenQueries({ lastShownAt: daysAgo(2), sessions: 10 });

    const { result } = await renderHook(() => useAutoShowUpgradeModal({ cooldownDays: 1 }));

    expect(result.current.canShowUpgradeModal).toBe(true);
  });

  it('marks the modal as shown now', async () => {
    givenQueries({ lastShownAt: null, sessions: 1 });
    const { result } = await renderHook(() => useAutoShowUpgradeModal());

    await act(() => {
      result.current.markShownUpgradeModal();
    });

    expect(mockSetLastShownAt).toHaveBeenCalledWith(mockClient, NOW.toISOString());
  });

  it('resets the last-shown date', async () => {
    givenQueries({ lastShownAt: daysAgo(1), sessions: 1 });
    const { result } = await renderHook(() => useAutoShowUpgradeModal());

    await act(() => {
      result.current.resetUpgradeModal();
    });

    expect(mockSetLastShownAt).toHaveBeenCalledWith(mockClient, null);
  });

  describe('when disabled', () => {
    it('skips both queries and never shows', async () => {
      givenQueries({ lastShownAt: null, sessions: 10 });

      const { result } = await renderHook(() => useAutoShowUpgradeModal({ enabled: false }));

      expect(mockLastShownQuery).toHaveBeenCalledWith({
        fetchPolicy: 'cache-first',
        skip: true,
      });
      expect(mockSessionCountQuery).toHaveBeenCalledWith({ skip: true });
      expect(result.current.canShowUpgradeModal).toBe(false);
    });

    it('neither marks nor resets the last-shown date', async () => {
      givenQueries({});
      const { result } = await renderHook(() => useAutoShowUpgradeModal({ enabled: false }));

      await act(() => {
        result.current.markShownUpgradeModal();
        result.current.resetUpgradeModal();
      });

      expect(mockSetLastShownAt).not.toHaveBeenCalled();
    });
  });
});
