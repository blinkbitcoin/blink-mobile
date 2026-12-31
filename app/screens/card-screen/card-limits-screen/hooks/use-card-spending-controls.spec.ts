import type { InMemoryCache } from '@apollo/client';
import { createCache } from '@app/graphql/cache';
import {
  CardSpendingControlsDocument,
  type CardSpendingControlsQuery,
  SpendingCategory,
  SpendingPeriod,
} from '@app/graphql/generated';
import {
  type LimitSlot,
  useCardSpendingControls,
} from '@app/screens/card-screen/card-limits-screen/hooks/use-card-spending-controls';
import { it } from '@jest/globals';
import { act, renderHook } from '@testing-library/react-native';

import { graphQLErrors, networkFailure } from '../../../../../__tests__/helpers/apollo-errors';

const mockUseControlsQuery = jest.fn();
const mockUseLimitSetMutation = jest.fn();
const mockUseLimitRemoveMutation = jest.fn();
const mockUseToggleSetMutation = jest.fn();
const mockLimitSet = jest.fn();
const mockLimitRemove = jest.fn();
const mockToggleSet = jest.fn();

jest.mock('@app/graphql/generated', () => ({
  ...jest.requireActual('@app/graphql/generated'),
  useCardSpendingControlsQuery: (...args: readonly unknown[]) => mockUseControlsQuery(...args),
  useCardSpendingLimitSetMutation: (...args: readonly unknown[]) =>
    mockUseLimitSetMutation(...args),
  useCardSpendingLimitRemoveMutation: (...args: readonly unknown[]) =>
    mockUseLimitRemoveMutation(...args),
  useCardSpendingToggleSetMutation: (...args: readonly unknown[]) =>
    mockUseToggleSetMutation(...args),
}));

const mockIsAuthed = jest.fn();
jest.mock('@app/graphql/is-authed-context', () => ({
  useIsAuthed: () => mockIsAuthed(),
}));

jest.mock('@app/hooks/use-display-currency', () => ({
  useDisplayCurrency: () => ({ getCurrencySymbol: () => '$' }),
}));

jest.mock('@app/graphql/utils', () => ({
  getErrorMessages: (error: { errors: readonly { message: string }[] }) =>
    error.errors.map((e) => e.message).join(', '),
}));

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({
    LL: {
      CardFlow: {
        CardLimits: {
          limitMustBePositive: () => 'Limit must be greater than zero',
          limitUpdateSuccess: () => 'Limit updated successfully',
          limitUpdateError: () => 'Failed to update limit',
          toggleUpdateError: () => 'Could not update this setting',
          invalidLimitAmount: () => 'Enter a valid amount with up to 2 decimals',
          limitAboveMaximum: ({ maximum }: { maximum: string }) =>
            `The limit can be at most ${maximum}`,
        },
      },
    },
  }),
}));

const mockToastShow = jest.fn();
jest.mock('@app/utils/toast', () => ({
  toastShow: (...args: readonly unknown[]) => mockToastShow(...args),
}));

type Window = {
  __typename: 'SpendingWindow';
  category: SpendingCategory;
  period: SpendingPeriod;
  spentCents: number;
  limitCents: number | null;
  maximumCents: number | null;
};
type Toggle = {
  __typename: 'SpendingToggle';
  category: SpendingCategory;
  enabled: boolean;
};

const SPENDING_DAILY: LimitSlot = {
  category: SpendingCategory.Spending,
  period: SpendingPeriod.Daily,
};
const SPENDING_MONTHLY: LimitSlot = {
  category: SpendingCategory.Spending,
  period: SpendingPeriod.Monthly,
};
const ATM_DAILY: LimitSlot = {
  category: SpendingCategory.Atm,
  period: SpendingPeriod.Daily,
};
const ATM_MONTHLY: LimitSlot = {
  category: SpendingCategory.Atm,
  period: SpendingPeriod.Monthly,
};
const SLOTS = [SPENDING_DAILY, SPENDING_MONTHLY, ATM_DAILY, ATM_MONTHLY];

const limitWindow = (
  slot: LimitSlot,
  limitCents: number | null,
  {
    spentCents = 0,
    maximumCents = null,
  }: { spentCents?: number; maximumCents?: number | null } = {},
): Window => ({
  __typename: 'SpendingWindow',
  ...slot,
  spentCents,
  limitCents,
  maximumCents,
});

const isWindowFor = (window: Window, slot: LimitSlot) =>
  window.category === slot.category && window.period === slot.period;

/** The server answers every window, set or not, so the ones a test doesn't name come
 *  back with no limit. */
const windowsWith = (windows: readonly Window[]) =>
  SLOTS.map(
    (slot) => windows.find((window) => isWindowFor(window, slot)) ?? limitWindow(slot, null),
  );

const toggle = (category: SpendingCategory, enabled: boolean): Toggle => ({
  __typename: 'SpendingToggle',
  category,
  enabled,
});
const atmToggle = (enabled: boolean) => toggle(SpendingCategory.Atm, enabled);

const buildControls = ({
  cardId = 'card-1',
  windows = [],
  toggles = [],
}: {
  cardId?: string;
  windows?: readonly Window[];
  toggles?: readonly Toggle[];
}): CardSpendingControlsQuery => ({
  __typename: 'Query',
  me: {
    __typename: 'User',
    id: 'user-1',
    defaultAccount: {
      __typename: 'ConsumerAccount',
      id: 'account-1',
      cards: [
        {
          __typename: 'Card',
          id: cardId,
          spendingControls: {
            __typename: 'CardSpendingControls',
            windows: windowsWith(windows),
            toggles,
          },
        },
      ],
    },
  },
});

const dailyLimit = limitWindow(ATM_DAILY, 20000);
const monthlyLimit = limitWindow(ATM_MONTHLY, 100000);
const spendingDaily = limitWindow(SPENDING_DAILY, 100000, {
  spentCents: 12000,
  maximumCents: 500000,
});

const controlsWithLimits = buildControls({ windows: [dailyLimit, monthlyLimit] });
const controlsWithoutRules = buildControls({});
const controlsWithAtmDisabled = buildControls({ toggles: [atmToggle(false)] });

const savedLimit = {
  data: {
    cardSpendingLimitSet: {
      limit: { __typename: 'SpendingLimit', ...ATM_DAILY, limitCents: 35050 },
    },
  },
};
const removedLimit = {
  data: {
    cardSpendingLimitRemove: {
      removedLimit: { __typename: 'SpendingLimit', ...ATM_MONTHLY },
    },
  },
};
const savedToggle = { data: { cardSpendingToggleSet: { toggle: atmToggle(false) } } };

const deferred = <T>() => {
  let resolve: (value: T) => void = () => {};
  const promise = new Promise<T>((settle) => {
    resolve = settle;
  });
  return { promise, resolve };
};

const mockReobserve = jest.fn();

const givenControls = (data: CardSpendingControlsQuery | undefined) =>
  mockUseControlsQuery.mockReturnValue({
    data,
    loading: false,
    observable: { reobserve: mockReobserve },
  });

const cacheWith = (data: CardSpendingControlsQuery) => {
  const cache = createCache();
  cache.writeQuery({ query: CardSpendingControlsDocument, data });
  return cache;
};

const cachedCard = (cache: InMemoryCache) =>
  cache.readQuery<CardSpendingControlsQuery>({ query: CardSpendingControlsDocument })?.me
    ?.defaultAccount?.cards?.[0];

const cacheUpdateOf = (useMutation: jest.Mock) => useMutation.mock.calls[0][0].update;

const savedLimitOf = (limitCents: number) => ({
  data: {
    cardSpendingLimitSet: {
      limit: { __typename: 'SpendingLimit', ...ATM_DAILY, limitCents },
    },
  },
});

const findWindowIn = (card: ReturnType<typeof cachedCard>, slot: LimitSlot) =>
  card?.spendingControls.windows.find(
    ({ category, period }) => category === slot.category && period === slot.period,
  );

/** Each save's request carries its number, for its answer to be told apart. */
const SAVE_CONTEXT = { save: expect.any(Number) };

const resetMocks = () => {
  jest.clearAllMocks();
  mockIsAuthed.mockReturnValue(true);
  givenControls(controlsWithLimits);
  mockUseLimitSetMutation.mockReturnValue([mockLimitSet]);
  mockUseLimitRemoveMutation.mockReturnValue([mockLimitRemove]);
  mockUseToggleSetMutation.mockReturnValue([mockToggleSet]);
  mockLimitSet.mockResolvedValue(savedLimit);
  mockLimitRemove.mockResolvedValue(removedLimit);
  mockToggleSet.mockResolvedValue(savedToggle);
  mockReobserve.mockResolvedValue({ data: controlsWithLimits });
};

describe('useCardSpendingControls', () => {
  beforeEach(resetMocks);

  describe('reading the controls', () => {
    it('asks for the controls only with a session', async () => {
      mockIsAuthed.mockReturnValue(false);
      await renderHook(() => useCardSpendingControls('card-1'));
      expect(mockUseControlsQuery).toHaveBeenLastCalledWith(
        expect.objectContaining({ skip: true }),
      );

      mockIsAuthed.mockReturnValue(true);
      await renderHook(() => useCardSpendingControls(''));
      expect(mockUseControlsQuery).toHaveBeenLastCalledWith(
        expect.objectContaining({
          skip: false,
          fetchPolicy: 'network-only',
          notifyOnNetworkStatusChange: true,
        }),
      );
    });

    it("reads the card's daily and monthly ATM limits", async () => {
      const { result } = await renderHook(() => useCardSpendingControls('card-1'));

      expect(result.current.windowOf(ATM_DAILY)?.limitCents).toBe(20000);
      expect(result.current.windowOf(ATM_MONTHLY)?.limitCents).toBe(100000);
      expect(result.current.hasControls).toBe(true);
    });

    it("reads each window's spending, limit and maximum", async () => {
      givenControls(buildControls({ windows: [spendingDaily] }));

      const { result } = await renderHook(() => useCardSpendingControls('card-1'));

      expect(result.current.windowOf(SPENDING_DAILY)).toEqual(spendingDaily);
      expect(result.current.windowOf(SPENDING_MONTHLY)?.limitCents).toBeNull();
    });

    it('has no window for a card the account does not hold', async () => {
      givenControls(buildControls({ cardId: 'card-2', windows: [spendingDaily] }));

      const { result } = await renderHook(() => useCardSpendingControls('card-1'));

      expect(result.current.windowOf(SPENDING_DAILY)).toBeUndefined();
    });

    it('treats a card with no ATM rules as unlimited and allowed', async () => {
      givenControls(controlsWithoutRules);

      const { result } = await renderHook(() => useCardSpendingControls('card-1'));

      expect(result.current.windowOf(ATM_DAILY)?.limitCents).toBeNull();
      expect(result.current.windowOf(ATM_MONTHLY)?.limitCents).toBeNull();
      expect(result.current.isToggleEnabled(SpendingCategory.Atm)).toBe(true);
      expect(result.current.isToggleEnabled(SpendingCategory.Online)).toBe(true);
      expect(result.current.isToggleEnabled(SpendingCategory.Contactless)).toBe(true);
    });

    it('reads each switch the card turned off on its own', async () => {
      givenControls(
        buildControls({
          toggles: [
            toggle(SpendingCategory.Online, false),
            toggle(SpendingCategory.Contactless, true),
          ],
        }),
      );

      const { result } = await renderHook(() => useCardSpendingControls('card-1'));

      expect(result.current.isToggleEnabled(SpendingCategory.Online)).toBe(false);
      expect(result.current.isToggleEnabled(SpendingCategory.Contactless)).toBe(true);
      expect(result.current.isToggleEnabled(SpendingCategory.Atm)).toBe(true);
    });

    it('reads ATM withdrawals as off when the card turned them off', async () => {
      givenControls(controlsWithAtmDisabled);

      const { result } = await renderHook(() => useCardSpendingControls('card-1'));

      expect(result.current.isToggleEnabled(SpendingCategory.Atm)).toBe(false);
    });

    it('has no controls for a card the account does not hold', async () => {
      givenControls(buildControls({ cardId: 'card-2', toggles: [atmToggle(false)] }));

      const { result } = await renderHook(() => useCardSpendingControls('card-1'));

      expect(result.current.hasControls).toBe(false);
      expect(result.current.hasControlsFailed).toBe(true);
    });

    it('has no controls before they arrive, and has not failed either', async () => {
      mockUseControlsQuery.mockReturnValue({
        data: undefined,
        loading: true,
        observable: { reobserve: mockReobserve },
      });

      const { result } = await renderHook(() => useCardSpendingControls('card-1'));

      expect(result.current.isControlsLoading).toBe(true);
      expect(result.current.hasControls).toBe(false);
      expect(result.current.hasControlsFailed).toBe(false);
    });

    /** Never read as a card with no ATM rules: that would show withdrawals allowed and no
     *  limit as if they were saved. */
    it('fails, rather than showing defaults, when the controls request fails', async () => {
      mockUseControlsQuery.mockReturnValue({
        data: undefined,
        loading: false,
        error: new Error('Network request failed'),
        observable: { reobserve: mockReobserve },
      });

      const { result } = await renderHook(() => useCardSpendingControls('card-1'));

      expect(result.current.hasControls).toBe(false);
      expect(result.current.isControlsLoading).toBe(false);
      expect(result.current.hasControlsFailed).toBe(true);
    });

    /** A read again with the card already held keeps the controls on screen, so a field
     *  being edited is not unmounted under the user. */
    it('keeps the controls on screen while it reads them again', async () => {
      mockUseControlsQuery.mockReturnValue({
        data: controlsWithLimits,
        loading: true,
        observable: { reobserve: mockReobserve },
      });

      const { result } = await renderHook(() => useCardSpendingControls('card-1'));

      expect(result.current.hasControls).toBe(true);
      expect(result.current.isControlsLoading).toBe(false);
      expect(result.current.hasControlsFailed).toBe(false);
    });

    /** The first read has the same deadline as the ones the hook asks for, so a stalled
     *  connection ends on the failure and its retry, not on the loader for good. */
    it('fails the first read once it runs past its deadline, and shows a late answer', async () => {
      jest.useFakeTimers();
      try {
        mockUseControlsQuery.mockReturnValue({
          data: undefined,
          loading: true,
          observable: { reobserve: mockReobserve },
        });
        const { result, rerender } = await renderHook(() => useCardSpendingControls('card-1'));

        await act(() => {
          jest.advanceTimersByTime(19_999);
        });
        expect(result.current.isControlsLoading).toBe(true);
        expect(result.current.hasControlsFailed).toBe(false);

        await act(() => {
          jest.advanceTimersByTime(1);
        });
        expect(result.current.isControlsLoading).toBe(false);
        expect(result.current.hasControlsFailed).toBe(true);

        mockUseControlsQuery.mockReturnValue({
          data: controlsWithLimits,
          loading: false,
          observable: { reobserve: mockReobserve },
        });
        await rerender({});
        expect(result.current.hasControls).toBe(true);
        expect(result.current.hasControlsFailed).toBe(false);
      } finally {
        jest.useRealTimers();
      }
    });

    it('has not failed while there is no session to ask with', async () => {
      mockIsAuthed.mockReturnValue(false);
      givenControls(undefined);

      const { result } = await renderHook(() => useCardSpendingControls('card-1'));

      expect(result.current.hasControlsFailed).toBe(false);
      expect(result.current.isControlsLoading).toBe(false);
    });

    it('holds the controls back on retry until the server answers', async () => {
      const read = deferred<{ data: CardSpendingControlsQuery }>();
      mockReobserve.mockReturnValue(read.promise);
      const { result } = await renderHook(() => useCardSpendingControls('card-1'));

      await act(() => {
        result.current.retryControls();
      });
      expect(mockReobserve).toHaveBeenCalledTimes(1);
      expect(mockReobserve).toHaveBeenCalledWith({ fetchPolicy: 'network-only' });
      expect(result.current.isControlsLoading).toBe(true);
      expect(result.current.hasControls).toBe(false);

      await act(async () => {
        read.resolve({ data: controlsWithLimits });
      });

      expect(result.current.isControlsLoading).toBe(false);
      expect(result.current.hasControls).toBe(true);
    });

    /** The card the client still holds is not shown as current once the read meant to
     *  confirm it failed: the failure stays, with its retry. */
    it('stays failed, with the card it held hidden, when the read fails', async () => {
      mockReobserve.mockRejectedValue(new Error('Network request failed'));
      const { result } = await renderHook(() => useCardSpendingControls('card-1'));

      await act(async () => {
        await result.current.retryControls();
      });

      expect(result.current.hasControlsFailed).toBe(true);
      expect(result.current.hasControls).toBe(false);
      expect(result.current.isControlsLoading).toBe(false);
    });

    /** Apollo answers the older read first when a newer one joins it, so its answer must
     *  not settle what the newer read is still out for. */
    it('stays loading when an older read answers while a newer one is out', async () => {
      const older = deferred<{ data: CardSpendingControlsQuery }>();
      const newer = deferred<{ data: CardSpendingControlsQuery }>();
      mockReobserve.mockReturnValueOnce(older.promise).mockReturnValueOnce(newer.promise);
      const { result } = await renderHook(() => useCardSpendingControls('card-1'));

      await act(() => {
        result.current.retryControls();
        result.current.retryControls();
      });
      await act(async () => {
        older.resolve({ data: controlsWithLimits });
      });

      expect(result.current.isControlsLoading).toBe(true);
      expect(result.current.hasControls).toBe(false);

      await act(async () => {
        newer.resolve({ data: controlsWithLimits });
      });

      expect(result.current.hasControls).toBe(true);
    });

    it('fails a read it asked for once that read runs past its deadline', async () => {
      jest.useFakeTimers();
      try {
        mockReobserve.mockReturnValue(new Promise(() => {}));
        const { result } = await renderHook(() => useCardSpendingControls('card-1'));

        await act(() => {
          result.current.retryControls();
        });
        await act(async () => {
          jest.advanceTimersByTime(20_000);
        });

        expect(result.current.hasControlsFailed).toBe(true);
        expect(result.current.isControlsLoading).toBe(false);
      } finally {
        jest.useRealTimers();
      }
    });

    it('lets only the latest read settle the controls', async () => {
      const newer = deferred<{ data: CardSpendingControlsQuery }>();
      let rejectOlder: (error: Error) => void = () => {};
      const olderRead = new Promise<{ data: CardSpendingControlsQuery }>((_, reject) => {
        rejectOlder = reject;
      });
      mockReobserve.mockReturnValueOnce(olderRead).mockReturnValueOnce(newer.promise);
      const { result } = await renderHook(() => useCardSpendingControls('card-1'));

      await act(() => {
        result.current.retryControls();
        result.current.retryControls();
      });
      await act(async () => {
        newer.resolve({ data: controlsWithLimits });
      });
      await act(async () => {
        rejectOlder(new Error('Network request failed'));
      });

      expect(result.current.hasControls).toBe(true);
      expect(result.current.hasControlsFailed).toBe(false);
    });
  });

  describe('writing answers into the cached card', () => {
    const cachedWindows = (cache: InMemoryCache) => cachedCard(cache)?.spendingControls.windows;

    it('puts a saved limit on its window and leaves the others as they were', async () => {
      const cache = cacheWith(controlsWithLimits);
      await renderHook(() => useCardSpendingControls('card-1'));

      cacheUpdateOf(mockUseLimitSetMutation)(cache, savedLimit);

      expect(cachedWindows(cache)).toEqual(
        windowsWith([limitWindow(ATM_DAILY, 35050), monthlyLimit]),
      );
    });

    it("lifts a removed limit and keeps the window's spending and maximum", async () => {
      const cache = cacheWith(
        buildControls({
          windows: [limitWindow(ATM_MONTHLY, 100000, { spentCents: 500, maximumCents: 900000 })],
        }),
      );
      await renderHook(() => useCardSpendingControls('card-1'));

      cacheUpdateOf(mockUseLimitRemoveMutation)(cache, removedLimit);

      expect(cachedWindows(cache)).toEqual(
        windowsWith([limitWindow(ATM_MONTHLY, null, { spentCents: 500, maximumCents: 900000 })]),
      );
    });

    it('keeps the spending window apart from the ATM window of the same period', async () => {
      const cache = cacheWith(buildControls({ windows: [spendingDaily, dailyLimit] }));
      await renderHook(() => useCardSpendingControls('card-1'));

      cacheUpdateOf(mockUseLimitSetMutation)(cache, savedLimit);

      expect(cachedWindows(cache)).toEqual(
        windowsWith([spendingDaily, limitWindow(ATM_DAILY, 35050)]),
      );
    });

    it('puts a saved switch in place of the previous one', async () => {
      const cache = cacheWith(controlsWithAtmDisabled);
      await renderHook(() => useCardSpendingControls('card-1'));

      cacheUpdateOf(mockUseToggleSetMutation)(cache, {
        data: { cardSpendingToggleSet: { toggle: atmToggle(true) } },
      });

      expect(cachedCard(cache)?.spendingControls.toggles).toEqual([atmToggle(true)]);
    });

    it("adds a switch the card didn't answer yet", async () => {
      const cache = cacheWith(controlsWithAtmDisabled);
      await renderHook(() => useCardSpendingControls('card-1'));

      cacheUpdateOf(mockUseToggleSetMutation)(cache, {
        data: {
          cardSpendingToggleSet: { toggle: toggle(SpendingCategory.Online, false) },
        },
      });

      expect(cachedCard(cache)?.spendingControls.toggles).toEqual([
        atmToggle(false),
        toggle(SpendingCategory.Online, false),
      ]);
    });

    it('leaves the cache alone when the answer carries no control', async () => {
      const cache = cacheWith(controlsWithLimits);
      await renderHook(() => useCardSpendingControls('card-1'));

      cacheUpdateOf(mockUseLimitSetMutation)(cache, { data: null });
      cacheUpdateOf(mockUseLimitRemoveMutation)(cache, { data: null });
      cacheUpdateOf(mockUseToggleSetMutation)(cache, { data: null });

      expect(cachedWindows(cache)).toEqual(windowsWith([dailyLimit, monthlyLimit]));
      expect(cachedCard(cache)?.spendingControls.toggles).toEqual([]);
    });

    it('writes nothing when the card is not cached', async () => {
      const cache = createCache();
      await renderHook(() => useCardSpendingControls('card-1'));

      cacheUpdateOf(mockUseLimitSetMutation)(cache, savedLimit);

      expect(cache.extract()).toEqual({});
    });
  });
});

describe('useCardSpendingControls saves', () => {
  beforeEach(resetMocks);

  describe('limits', () => {
    it('saves a new daily limit in cents and confirms it', async () => {
      const { result } = await renderHook(() => useCardSpendingControls('card-1'));

      await act(async () => {
        await result.current.updateLimit(ATM_DAILY, '350.5');
      });

      expect(mockLimitSet).toHaveBeenCalledWith({
        context: SAVE_CONTEXT,
        variables: {
          input: {
            cardId: 'card-1',
            category: SpendingCategory.Atm,
            period: SpendingPeriod.Daily,
            limitCents: 35050,
          },
        },
      });
      expect(mockToastShow).toHaveBeenCalledWith(
        expect.objectContaining({
          message: 'Limit updated successfully',
          type: 'success',
        }),
      );
    });

    it('saves a spending limit under the spending category', async () => {
      const { result } = await renderHook(() => useCardSpendingControls('card-1'));

      await act(async () => {
        await result.current.updateLimit(SPENDING_MONTHLY, '4000');
      });

      expect(mockLimitSet).toHaveBeenCalledWith({
        context: SAVE_CONTEXT,
        variables: {
          input: {
            cardId: 'card-1',
            category: SpendingCategory.Spending,
            period: SpendingPeriod.Monthly,
            limitCents: 400000,
          },
        },
      });
    });

    it("refuses a limit above the window's maximum and says the maximum", async () => {
      givenControls(buildControls({ windows: [spendingDaily] }));
      const { result } = await renderHook(() => useCardSpendingControls('card-1'));

      await act(async () => {
        await result.current.updateLimit(SPENDING_DAILY, '5000.01');
      });

      expect(mockLimitSet).not.toHaveBeenCalled();
      expect(mockToastShow).toHaveBeenCalledWith(
        expect.objectContaining({ message: 'The limit can be at most $5,000' }),
      );
    });

    it("takes a limit equal to the window's maximum", async () => {
      givenControls(buildControls({ windows: [spendingDaily] }));
      const { result } = await renderHook(() => useCardSpendingControls('card-1'));

      await act(async () => {
        await result.current.updateLimit(SPENDING_DAILY, '5000');
      });

      expect(mockLimitSet).toHaveBeenCalledWith({
        context: SAVE_CONTEXT,
        variables: { input: expect.objectContaining({ limitCents: 500000 }) },
      });
    });

    it('sends one save when two land in the same frame', async () => {
      const pendingSave = deferred<typeof savedLimit>();
      mockLimitSet.mockReturnValue(pendingSave.promise);
      const { result } = await renderHook(() => useCardSpendingControls('card-1'));
      const { updateLimit } = result.current;

      await act(() => {
        updateLimit(ATM_DAILY, '300');
        updateLimit(SPENDING_DAILY, '400');
      });
      await act(async () => {
        pendingSave.resolve(savedLimit);
      });

      expect(mockLimitSet).toHaveBeenCalledTimes(1);
    });

    it('saves a new monthly limit for the monthly period', async () => {
      const { result } = await renderHook(() => useCardSpendingControls('card-1'));

      await act(async () => {
        await result.current.updateLimit(ATM_MONTHLY, '2000');
      });

      expect(mockLimitSet).toHaveBeenCalledWith({
        context: SAVE_CONTEXT,
        variables: {
          input: expect.objectContaining({
            period: SpendingPeriod.Monthly,
            limitCents: 200000,
          }),
        },
      });
    });

    it('lifts the limit when its field is emptied', async () => {
      const { result } = await renderHook(() => useCardSpendingControls('card-1'));

      await act(async () => {
        await result.current.updateLimit(ATM_MONTHLY, '  ');
      });

      expect(mockLimitRemove).toHaveBeenCalledWith({
        context: SAVE_CONTEXT,
        variables: {
          input: {
            cardId: 'card-1',
            category: SpendingCategory.Atm,
            period: SpendingPeriod.Monthly,
          },
        },
      });
      expect(mockLimitSet).not.toHaveBeenCalled();
    });

    it('leaves an empty field alone when there was no limit to lift', async () => {
      givenControls(controlsWithoutRules);
      const { result } = await renderHook(() => useCardSpendingControls('card-1'));

      await act(async () => {
        await result.current.updateLimit(ATM_DAILY, '');
      });

      expect(mockLimitRemove).not.toHaveBeenCalled();
      expect(mockToastShow).not.toHaveBeenCalled();
    });

    it('leaves an unchanged amount alone', async () => {
      const { result } = await renderHook(() => useCardSpendingControls('card-1'));

      await act(async () => {
        await result.current.updateLimit(ATM_DAILY, '200');
      });

      expect(mockLimitSet).not.toHaveBeenCalled();
      expect(mockToastShow).not.toHaveBeenCalled();
    });

    it.each(['0', '0.00'])('refuses %s as a limit', async (dollars) => {
      const { result } = await renderHook(() => useCardSpendingControls('card-1'));

      await act(async () => {
        await result.current.updateLimit(ATM_DAILY, dollars);
      });

      expect(mockLimitSet).not.toHaveBeenCalled();
      expect(mockToastShow).toHaveBeenCalledWith(
        expect.objectContaining({ message: 'Limit must be greater than zero' }),
      );
    });

    it.each([
      ['a numeric prefix', '100abc'],
      ['letters', 'abc'],
      ['a sign', '-20'],
      ['a repeated separator', '100..50'],
      ['more than two decimals', '100.505'],
      ['an amount beyond what the API takes', '21474836.48'],
    ])('saves nothing for %s and says why', async (_case, dollars) => {
      const { result } = await renderHook(() => useCardSpendingControls('card-1'));

      await act(async () => {
        await result.current.updateLimit(ATM_DAILY, dollars);
      });

      expect(mockLimitSet).not.toHaveBeenCalled();
      expect(mockToastShow).toHaveBeenCalledWith(
        expect.objectContaining({
          message: 'Enter a valid amount with up to 2 decimals',
        }),
      );
    });

    it('takes a comma as the decimal separator', async () => {
      const { result } = await renderHook(() => useCardSpendingControls('card-1'));

      await act(async () => {
        await result.current.updateLimit(ATM_DAILY, '350,50');
      });

      expect(mockLimitSet).toHaveBeenCalledWith({
        context: SAVE_CONTEXT,
        variables: {
          input: expect.objectContaining({ limitCents: 35050 }),
        },
      });
    });

    it('marks the period as saving until the server answers', async () => {
      const pendingSave = deferred<typeof savedLimit>();
      mockLimitSet.mockReturnValue(pendingSave.promise);
      const { result } = await renderHook(() => useCardSpendingControls('card-1'));

      await act(() => {
        result.current.updateLimit(ATM_MONTHLY, '1500');
      });

      expect(result.current.updatingLimit).toEqual(ATM_MONTHLY);

      await act(async () => {
        pendingSave.resolve(savedLimit);
      });

      expect(result.current.updatingLimit).toBeNull();
    });

    it("shows the server's errors and skips the confirmation", async () => {
      mockLimitSet.mockResolvedValue({
        data: undefined,
        error: graphQLErrors('Card not found', 'Try again'),
      });
      const { result } = await renderHook(() => useCardSpendingControls('card-1'));

      await act(async () => {
        await result.current.updateLimit(ATM_DAILY, '300');
      });

      expect(mockToastShow).toHaveBeenCalledTimes(1);
      expect(mockToastShow).toHaveBeenCalledWith(
        expect.objectContaining({ message: 'Card not found, Try again' }),
      );
      expect(result.current.updatingLimit).toBeNull();
    });

    /** A refusal says the save did not land, so the controls on screen are still what the
     *  server holds and there is nothing to read again. */
    it('keeps the controls after the server refuses a save', async () => {
      mockLimitSet.mockResolvedValue({
        data: undefined,
        error: graphQLErrors('Card not found'),
      });
      const { result } = await renderHook(() => useCardSpendingControls('card-1'));

      await act(async () => {
        await result.current.updateLimit(ATM_DAILY, '300');
      });

      expect(mockReobserve).not.toHaveBeenCalled();
      expect(result.current.hasControls).toBe(true);
    });

    it('reports a failed update when the server sends nothing back', async () => {
      mockLimitRemove.mockResolvedValue({ data: null });
      const { result } = await renderHook(() => useCardSpendingControls('card-1'));

      await act(async () => {
        await result.current.updateLimit(ATM_DAILY, '');
      });

      expect(mockToastShow).toHaveBeenCalledTimes(1);
      expect(mockToastShow).toHaveBeenCalledWith(
        expect.objectContaining({ message: 'Failed to update limit' }),
      );
    });

    it('shows the network error when the request fails', async () => {
      mockLimitSet.mockRejectedValue(new Error('Network failure'));
      const { result } = await renderHook(() => useCardSpendingControls('card-1'));

      await act(async () => {
        await result.current.updateLimit(ATM_DAILY, '300');
      });

      expect(mockToastShow).toHaveBeenCalledWith(
        expect.objectContaining({ message: 'Network failure' }),
      );
      expect(result.current.updatingLimit).toBeNull();
    });

    /** A lost answer is not proof the removal never landed: the controls are held back and
     *  read again, so the screen shows what the server holds instead of the limit it had. */
    it('holds the controls back and reads them again after a save lost on the network', async () => {
      const read = deferred<{ data: CardSpendingControlsQuery }>();
      mockReobserve.mockReturnValue(read.promise);
      mockLimitRemove.mockRejectedValue(networkFailure());
      const { result } = await renderHook(() => useCardSpendingControls('card-1'));

      let save: Promise<void> | undefined;
      await act(async () => {
        save = result.current.updateLimit(ATM_MONTHLY, '');
      });
      expect(mockReobserve).toHaveBeenCalledTimes(1);
      expect(result.current.hasControls).toBe(false);
      expect(result.current.isControlsLoading).toBe(true);
      expect(result.current.hasControlsFailed).toBe(false);
      expect(result.current.updatingLimit).toEqual(ATM_MONTHLY);

      await act(async () => {
        read.resolve({ data: controlsWithLimits });
        await save;
      });

      expect(result.current.hasControls).toBe(true);
      expect(result.current.updatingLimit).toBeNull();
    });

    /** A save past its deadline may still land, so it counts as lost: the controls are
     *  read again, and every control stays locked until then. */
    it('treats a save past its deadline as lost and reads the controls again', async () => {
      jest.useFakeTimers();
      try {
        mockLimitSet.mockReturnValue(new Promise(() => {}));
        const read = deferred<{ data: CardSpendingControlsQuery }>();
        mockReobserve.mockReturnValue(read.promise);
        const { result } = await renderHook(() => useCardSpendingControls('card-1'));

        await act(() => {
          result.current.updateLimit(ATM_DAILY, '300');
        });
        await act(async () => {
          jest.advanceTimersByTime(19_999);
        });
        expect(mockReobserve).not.toHaveBeenCalled();
        expect(result.current.isSaving).toBe(true);

        await act(async () => {
          jest.advanceTimersByTime(1);
        });
        expect(mockToastShow).toHaveBeenCalledWith(
          expect.objectContaining({ message: 'Failed to update limit' }),
        );
        expect(mockReobserve).toHaveBeenCalledTimes(1);
        expect(result.current.hasControls).toBe(false);
        expect(result.current.isSaving).toBe(true);

        await act(async () => {
          read.resolve({ data: controlsWithLimits });
        });
        expect(result.current.hasControls).toBe(true);
        expect(result.current.isSaving).toBe(false);
      } finally {
        jest.useRealTimers();
      }
    });

    /** It may have landed at the server after the newer one, so the cache keeps the
     *  newer answer and the server is asked what it holds. */
    it('writes nothing from a save past its deadline that lands after a newer one, and reads the controls again', async () => {
      jest.useFakeTimers();
      try {
        const late = deferred<typeof savedLimit>();
        mockLimitSet.mockReturnValueOnce(late.promise);
        const cache = cacheWith(controlsWithLimits);
        const { result } = await renderHook(() => useCardSpendingControls('card-1'));

        await act(() => {
          result.current.updateLimit(ATM_DAILY, '300');
        });
        await act(async () => {
          jest.advanceTimersByTime(20_000);
        });
        expect(mockReobserve).toHaveBeenCalledTimes(1);
        await act(async () => {
          await result.current.updateLimit(ATM_DAILY, '350.50');
        });

        const [[{ context: overtaken }], [{ context: newer }]] = mockLimitSet.mock.calls;
        const lateAnswer = {
          data: {
            cardSpendingLimitSet: {
              limit: { __typename: 'SpendingLimit', ...ATM_DAILY, limitCents: 30000 },
            },
          },
        };
        const update = cacheUpdateOf(mockUseLimitSetMutation);
        update(cache, savedLimit, { context: newer });
        update(cache, lateAnswer, { context: overtaken });

        expect(findWindowIn(cachedCard(cache), ATM_DAILY)?.limitCents).toBe(35050);

        await act(async () => {
          late.resolve(lateAnswer);
        });
        expect(mockReobserve).toHaveBeenCalledTimes(2);
      } finally {
        jest.useRealTimers();
      }
    });

    /** The screen was left and opened again meanwhile. */
    it('writes nothing from a save past its deadline on a screen left since, once a newer one answered', async () => {
      jest.useFakeTimers();
      try {
        const late = deferred<typeof savedLimit>();
        mockLimitSet.mockReturnValueOnce(late.promise);
        const cache = cacheWith(controlsWithLimits);
        const first = await renderHook(() => useCardSpendingControls('card-1'));
        await act(() => {
          first.result.current.updateLimit(ATM_DAILY, '300');
        });
        await act(async () => {
          jest.advanceTimersByTime(20_000);
        });
        const firstUpdate = cacheUpdateOf(mockUseLimitSetMutation);
        await first.unmount();

        const second = await renderHook(() => useCardSpendingControls('card-1'));
        await act(async () => {
          await second.result.current.updateLimit(ATM_DAILY, '350.50');
        });
        const [[{ context: overtaken }]] = mockLimitSet.mock.calls;
        firstUpdate(cache, savedLimitOf(30000), { context: overtaken });

        expect(findWindowIn(cachedCard(cache), ATM_DAILY)?.limitCents).toBe(20000);
      } finally {
        jest.useRealTimers();
      }
    });

    /** Answered before the server takes the save out, the read could write over it. */
    it('waits for a newer save to settle before reading the controls a save overtaken by it calls for', async () => {
      jest.useFakeTimers();
      try {
        const late = deferred<typeof savedLimit>();
        const newer = deferred<typeof savedLimit>();
        mockLimitSet.mockReturnValueOnce(late.promise).mockReturnValueOnce(newer.promise);
        const { result } = await renderHook(() => useCardSpendingControls('card-1'));
        await act(() => {
          result.current.updateLimit(ATM_DAILY, '300');
        });
        await act(async () => {
          jest.advanceTimersByTime(20_000);
        });
        expect(mockReobserve).toHaveBeenCalledTimes(1);

        let newerSave: Promise<void> = Promise.resolve();
        await act(async () => {
          newerSave = result.current.updateLimit(ATM_DAILY, '350.50');
        });
        await act(async () => {
          late.resolve(savedLimitOf(30000));
        });
        expect(mockReobserve).toHaveBeenCalledTimes(1);

        await act(async () => {
          newer.resolve(savedLimit);
          await newerSave;
        });
        expect(mockReobserve).toHaveBeenCalledTimes(2);
      } finally {
        jest.useRealTimers();
      }
    });

    it('reads the controls again when a save past its deadline is lost after a newer one answered', async () => {
      jest.useFakeTimers();
      try {
        let loseLate: (error: Error) => void = () => undefined;
        mockLimitSet.mockReturnValueOnce(
          new Promise((_, reject) => {
            loseLate = reject;
          }),
        );
        const { result } = await renderHook(() => useCardSpendingControls('card-1'));
        await act(() => {
          result.current.updateLimit(ATM_DAILY, '300');
        });
        await act(async () => {
          jest.advanceTimersByTime(20_000);
        });
        await act(async () => {
          await result.current.updateLimit(ATM_DAILY, '350.50');
        });
        expect(mockReobserve).toHaveBeenCalledTimes(1);

        await act(async () => {
          loseLate(networkFailure());
        });

        expect(mockReobserve).toHaveBeenCalledTimes(2);
      } finally {
        jest.useRealTimers();
      }
    });

    it('reads the controls again after a save answered with nothing', async () => {
      mockLimitRemove.mockResolvedValue({ data: null });
      const { result } = await renderHook(() => useCardSpendingControls('card-1'));

      await act(async () => {
        await result.current.updateLimit(ATM_MONTHLY, '');
      });

      expect(mockReobserve).toHaveBeenCalledTimes(1);
      expect(result.current.hasControls).toBe(true);
    });

    /** With the client's default error policy a refusal arrives thrown, its GraphQL errors
     *  in hand and no network error: it did not land, so nothing is read again. */
    it('keeps the controls after a refusal thrown by the client', async () => {
      mockLimitSet.mockRejectedValue(new Error('Card not found'));
      const { result } = await renderHook(() => useCardSpendingControls('card-1'));

      await act(async () => {
        await result.current.updateLimit(ATM_DAILY, '300');
      });

      expect(mockReobserve).not.toHaveBeenCalled();
      expect(result.current.hasControls).toBe(true);
    });

    /** Refused before any render, so a second tap in the frame of the failure cannot start
     *  a save that an older read could then overwrite. */
    it('saves nothing while the controls are held back', async () => {
      mockReobserve.mockReturnValue(new Promise(() => {}));
      mockLimitRemove.mockRejectedValue(networkFailure());
      const { result } = await renderHook(() => useCardSpendingControls('card-1'));
      const { updateLimit, setToggle } = result.current;

      await act(async () => {
        result.current.updateLimit(ATM_MONTHLY, '');
      });
      await act(async () => {
        await updateLimit(ATM_DAILY, '300');
        await setToggle(SpendingCategory.Atm, false);
      });

      expect(mockLimitSet).not.toHaveBeenCalled();
      expect(mockToggleSet).not.toHaveBeenCalled();
    });

    it('reads nothing again after a save that worked', async () => {
      const { result } = await renderHook(() => useCardSpendingControls('card-1'));

      await act(async () => {
        await result.current.updateLimit(ATM_DAILY, '300');
      });

      expect(mockReobserve).not.toHaveBeenCalled();
    });

    it('falls back to a generic message for a failure without one', async () => {
      mockLimitSet.mockRejectedValue('offline');
      const { result } = await renderHook(() => useCardSpendingControls('card-1'));

      await act(async () => {
        await result.current.updateLimit(ATM_DAILY, '300');
      });

      expect(mockToastShow).toHaveBeenCalledWith(
        expect.objectContaining({ message: 'Failed to update limit' }),
      );
    });
  });

  describe('switches', () => {
    it('turns ATM withdrawals off without a confirmation toast', async () => {
      const { result } = await renderHook(() => useCardSpendingControls('card-1'));

      await act(async () => {
        await result.current.setToggle(SpendingCategory.Atm, false);
      });

      expect(mockToggleSet).toHaveBeenCalledWith({
        context: SAVE_CONTEXT,
        variables: {
          input: { cardId: 'card-1', category: SpendingCategory.Atm, enabled: false },
        },
      });
      expect(mockToastShow).not.toHaveBeenCalled();
    });

    it.each([SpendingCategory.Online, SpendingCategory.Contactless])(
      'turns %s payments off under their own category',
      async (category) => {
        const { result } = await renderHook(() => useCardSpendingControls('card-1'));

        await act(async () => {
          await result.current.setToggle(category, false);
        });

        expect(mockToggleSet).toHaveBeenCalledWith({
          context: SAVE_CONTEXT,
          variables: { input: { cardId: 'card-1', category, enabled: false } },
        });
      },
    );

    it('starts no other save while a switch saves', async () => {
      const pendingSave = deferred<typeof savedToggle>();
      mockToggleSet.mockReturnValue(pendingSave.promise);
      const { result } = await renderHook(() => useCardSpendingControls('card-1'));

      await act(() => {
        result.current.setToggle(SpendingCategory.Online, false);
      });

      expect(result.current.isSaving).toBe(true);
      expect(result.current.isToggleEnabled(SpendingCategory.Online)).toBe(false);
      expect(result.current.isToggleEnabled(SpendingCategory.Contactless)).toBe(true);

      await act(async () => {
        await result.current.setToggle(SpendingCategory.Contactless, false);
        await result.current.updateLimit(ATM_DAILY, '300');
      });
      expect(mockToggleSet).toHaveBeenCalledTimes(1);
      expect(mockLimitSet).not.toHaveBeenCalled();

      await act(async () => {
        pendingSave.resolve(savedToggle);
      });

      expect(result.current.isSaving).toBe(false);
    });

    it('holds the requested value while saving and keeps it once saved', async () => {
      const pendingSave = deferred<typeof savedToggle>();
      mockToggleSet.mockReturnValue(pendingSave.promise);
      const { result, rerender } = await renderHook(() => useCardSpendingControls('card-1'));

      await act(() => {
        result.current.setToggle(SpendingCategory.Atm, false);
      });

      expect(result.current.isToggleEnabled(SpendingCategory.Atm)).toBe(false);
      expect(result.current.isSaving).toBe(true);

      givenControls(controlsWithAtmDisabled);
      await rerender({});
      await act(async () => {
        pendingSave.resolve(savedToggle);
      });

      expect(result.current.isToggleEnabled(SpendingCategory.Atm)).toBe(false);
      expect(result.current.isSaving).toBe(false);
    });

    it('goes back to the saved value when saving fails', async () => {
      mockToggleSet.mockRejectedValue(new Error('Network failure'));
      const { result } = await renderHook(() => useCardSpendingControls('card-1'));

      await act(async () => {
        await result.current.setToggle(SpendingCategory.Atm, false);
      });

      expect(result.current.isToggleEnabled(SpendingCategory.Atm)).toBe(true);
      expect(result.current.isSaving).toBe(false);
      expect(mockToastShow).toHaveBeenCalledWith(
        expect.objectContaining({ message: 'Network failure' }),
      );
    });

    it('reads the controls again after a switch lost on the network', async () => {
      mockToggleSet.mockRejectedValue(networkFailure());
      const { result } = await renderHook(() => useCardSpendingControls('card-1'));

      await act(async () => {
        await result.current.setToggle(SpendingCategory.Atm, false);
      });

      expect(mockReobserve).toHaveBeenCalledTimes(1);
      expect(result.current.isSaving).toBe(false);
    });

    it('holds every control back after a switch lost on the network until the read answers', async () => {
      const read = deferred<{ data: CardSpendingControlsQuery }>();
      mockReobserve.mockReturnValue(read.promise);
      mockToggleSet.mockRejectedValue(networkFailure());
      const { result } = await renderHook(() => useCardSpendingControls('card-1'));

      let save: Promise<void> | undefined;
      await act(async () => {
        save = result.current.setToggle(SpendingCategory.Contactless, false);
      });
      expect(result.current.hasControls).toBe(false);
      expect(result.current.isSaving).toBe(true);

      await act(async () => {
        read.resolve({
          data: buildControls({ toggles: [toggle(SpendingCategory.Contactless, false)] }),
        });
        await save;
      });

      expect(result.current.hasControls).toBe(true);
      expect(result.current.isSaving).toBe(false);
    });

    it('reports a failed switch when the server sends nothing back', async () => {
      mockToggleSet.mockResolvedValue({ data: null });
      const { result } = await renderHook(() => useCardSpendingControls('card-1'));

      await act(async () => {
        await result.current.setToggle(SpendingCategory.Atm, false);
      });

      expect(mockToastShow).toHaveBeenCalledWith(
        expect.objectContaining({ message: 'Could not update this setting' }),
      );
      expect(result.current.isToggleEnabled(SpendingCategory.Atm)).toBe(true);
    });
  });
});
