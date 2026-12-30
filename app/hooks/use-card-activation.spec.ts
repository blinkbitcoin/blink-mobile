import {
  CardActivationOnAccountFragmentDoc,
  CardActivationStep,
  CardStatus,
  CardType,
} from '@app/graphql/generated';
import { ACTIVATION_READ_WAIT_MS, useCardActivation } from '@app/hooks/use-card-activation';
import { CARD } from '@app/types/amounts';
import { it } from '@jest/globals';
import type { NavigationState } from '@react-navigation/native';
import { act, renderHook } from '@testing-library/react-native';

const mockUseIsAuthed = jest.fn();
jest.mock('@app/graphql/is-authed-context', () => ({
  useIsAuthed: () => mockUseIsAuthed(),
}));

type MutationOptions = {
  update: (cache: FakeCache, result: { data?: Record<string, unknown> | null }) => void;
};

const mockUseCardActivationQuery = jest.fn();
const mockUpdateStep = jest.fn();
const mockComplete = jest.fn();
let mockIsCompleting = false;
let mockStepUpdateOptions: MutationOptions | undefined;
let mockCompleteOptions: MutationOptions | undefined;
jest.mock('@app/graphql/generated', () => ({
  ...jest.requireActual('@app/graphql/generated'),
  useCardActivationQuery: (options: Record<string, unknown>) => mockUseCardActivationQuery(options),
  useCardActivationStepUpdateMutation: (options: MutationOptions) => {
    mockStepUpdateOptions = options;
    return [mockUpdateStep];
  },
  useCardActivationCompleteMutation: (options: MutationOptions) => {
    mockCompleteOptions = options;
    return [mockComplete, { loading: mockIsCompleting }];
  },
}));

const mockNavigate = jest.fn();
const mockReplace = jest.fn();
const mockDispatch = jest.fn();
const mockNavigation = {
  navigate: mockNavigate,
  replace: mockReplace,
  dispatch: mockDispatch,
  isFocused: () => mockIsFocused,
};
/** Runs the effect only while the screen is in front, as react-navigation does, so a
 *  screen left under another is told apart from the one the member sees. */
let mockIsFocused = true;
jest.mock('@react-navigation/native', () => {
  const ReactActual = jest.requireActual('react');
  return {
    ...jest.requireActual('@react-navigation/native'),
    useNavigation: () => mockNavigation,
    useFocusEffect: (effect: () => void) => {
      const isFocused = mockIsFocused;
      ReactActual.useEffect(() => {
        if (isFocused) effect();
      }, [effect, isFocused]);
    },
  };
});

const mockToastShow = jest.fn();
jest.mock('@app/utils/toast', () => ({
  toastShow: (...args: unknown[]) => mockToastShow(...args),
}));

const mockRecordAppError = jest.fn();
jest.mock('@app/utils/error-reporting', () => ({
  ...jest.requireActual('@app/utils/error-reporting'),
  recordAppError: (...args: unknown[]) => mockRecordAppError(...args),
}));

const mockLL = {
  errors: { unexpectedError: () => 'Something went wrong' },
  CardFlow: { Activation: { readUnanswered: () => "We couldn't load your card setup" } },
};
jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({ LL: mockLL }),
}));

type FakeCache = {
  identify: jest.Mock;
  writeFragment: jest.Mock;
};

type CardRow = {
  __typename: 'Card';
  id: string;
  cardType: CardType;
  status: CardStatus;
  pinSetAt: string | null;
  walletAddedAt: string | null;
};

const virtualCard: CardRow = {
  __typename: 'Card',
  id: 'card-virtual',
  cardType: CardType.Virtual,
  status: CardStatus.Active,
  pinSetAt: null,
  walletAddedAt: null,
};

/** A card the app told blink-card it added to Apple Pay or Google Pay. */
const virtualCardInWallet: CardRow = {
  ...virtualCard,
  walletAddedAt: '2026-11-01T00:00:00Z',
};

/** A member past the PIN step has set it on the card the app shows. */
const virtualCardWithPin: CardRow = { ...virtualCard, pinSetAt: '2026-11-01T00:00:00Z' };

const physicalCard: CardRow = {
  __typename: 'Card',
  id: 'card-physical',
  cardType: CardType.Physical,
  status: CardStatus.NotActivated,
  pinSetAt: null,
  walletAddedAt: null,
};

type ActivationData = {
  step?: CardActivationStep;
  setupCompletedAt?: string | null;
  cards?: CardRow[];
  hasActivation?: boolean;
};

const dataWith = ({
  step = CardActivationStep.Activated,
  setupCompletedAt = null,
  cards = [virtualCard],
  hasActivation = true,
}: ActivationData = {}) => ({
  me: {
    __typename: 'User' as const,
    id: 'user-1',
    defaultAccount: {
      __typename: 'ConsumerAccount' as const,
      id: 'acct-1',
      cardActivation: hasActivation
        ? { __typename: 'CardActivation' as const, step, setupCompletedAt }
        : null,
      cards,
    },
  },
});

const mockRefetch = jest.fn();
const answerWith = (data: ReturnType<typeof dataWith> | undefined, loading = false) =>
  mockUseCardActivationQuery.mockReturnValue({ data, loading, refetch: mockRefetch });

const stackState = (names: string[]): NavigationState =>
  ({
    key: 'root',
    index: names.length - 1,
    routeNames: names,
    routes: names.map((name) => ({ name, key: `${name}-key` })),
    type: 'stack',
    stale: false,
  }) as NavigationState;

type ResetAction = {
  type: string;
  payload: { index: number; routes: { name: string; params?: object }[] };
};

const resetOn = (names: string[], call = 0): ResetAction =>
  mockDispatch.mock.calls[call][0](stackState(names));

const routeNamesOf = (action: ResetAction) => action.payload.routes.map(({ name }) => name);

const fakeCache = (): FakeCache => ({
  identify: jest.fn(() => 'ConsumerAccount:acct-1'),
  writeFragment: jest.fn(),
});

const resetMocks = () => {
  jest.clearAllMocks();
  mockUseIsAuthed.mockReturnValue(true);
  mockIsFocused = true;
  mockIsCompleting = false;
  mockStepUpdateOptions = undefined;
  mockCompleteOptions = undefined;
  mockUpdateStep.mockResolvedValue({ data: {} });
  mockComplete.mockResolvedValue({ data: {} });
  mockRefetch.mockResolvedValue({ data: {} });
};

describe('useCardActivation', () => {
  beforeEach(resetMocks);

  describe('reading the activation', () => {
    it("leaves an open activation at a step this build doesn't know unknown", async () => {
      answerWith(dataWith({ step: 'WALLET' as CardActivationStep }));
      const { result } = await renderHook(() => useCardActivation());

      expect(result.current.isPending).toBe(false);
      expect(result.current.isComplete).toBe(false);
      expect(result.current.place).toBeUndefined();
    });

    it('keeps a completed activation complete whatever step it ended on', async () => {
      answerWith(
        dataWith({
          step: 'WALLET' as CardActivationStep,
          setupCompletedAt: '2026-11-20T10:00:00Z',
        }),
      );
      const { result } = await renderHook(() => useCardActivation());

      expect(result.current.isComplete).toBe(true);
      expect(result.current.place).toBe('DONE');
    });

    it('reads nothing without a session, or when asked to skip', async () => {
      answerWith(undefined);
      mockUseIsAuthed.mockReturnValue(false);
      await renderHook(() => useCardActivation());

      expect(mockUseCardActivationQuery).toHaveBeenLastCalledWith(
        expect.objectContaining({ skip: true }),
      );

      mockUseIsAuthed.mockReturnValue(true);
      await renderHook(() => useCardActivation({ skip: true }));

      expect(mockUseCardActivationQuery).toHaveBeenLastCalledWith(
        expect.objectContaining({ skip: true }),
      );
    });

    it('asks the network on every mount', async () => {
      answerWith(undefined);
      await renderHook(() => useCardActivation());

      expect(mockUseCardActivationQuery).toHaveBeenCalledWith({
        skip: false,
        fetchPolicy: 'network-only',
        nextFetchPolicy: 'cache-first',
        context: { queryDeduplication: false },
      });
    });

    it('waits while the first read is out', async () => {
      answerWith(undefined, true);
      const { result } = await renderHook(() => useCardActivation());

      expect(result.current.isWaiting).toBe(true);
      expect(result.current.isPending).toBe(false);
    });

    it('leaves the activation unknown when the member has none', async () => {
      answerWith(dataWith({ hasActivation: false }));
      const { result } = await renderHook(() => useCardActivation());

      expect(result.current.isWaiting).toBe(false);
      expect(result.current.isPending).toBe(false);
      expect(result.current.isComplete).toBe(false);
      expect(result.current.place).toBeUndefined();
    });

    it('places a member mid-activation past the steps they took', async () => {
      answerWith(dataWith({ cards: [physicalCard, virtualCard] }));
      const { result } = await renderHook(() => useCardActivation());

      expect(result.current.isPending).toBe(true);
      expect(result.current.place).toBe(CardActivationStep.Pin);
    });

    it('reads the PIN from the newest card, the one the app shows', async () => {
      answerWith(dataWith({ step: CardActivationStep.Pin, cards: [virtualCardWithPin] }));
      const withPin = await renderHook(() => useCardActivation());

      expect(withPin.result.current.place).toBe(CardActivationStep.OfferOtherWay);

      answerWith(
        dataWith({
          step: CardActivationStep.Pin,
          cards: [physicalCard, virtualCardWithPin],
        }),
      );
      const orderedSince = await renderHook(() => useCardActivation());

      expect(orderedSince.result.current.place).toBe(CardActivationStep.Pin);
    });

    it('counts a card in the wallet as the first way taken', async () => {
      answerWith(dataWith({ cards: [virtualCardInWallet] }));
      const { result } = await renderHook(() => useCardActivation());

      expect(result.current.place).toBe(CardActivationStep.Pin);
    });

    /** blink-card keeps the dead row newest first and refuses it a PIN, so reading it
     *  would hold the member on a PIN step no card can take. */
    for (const status of [CardStatus.Failed, CardStatus.Canceled]) {
      it(`resumes past a ${status} newest physical card, on the valid virtual card`, async () => {
        const deadPhysical = { ...physicalCard, id: 'card-dead', status };
        answerWith(
          dataWith({
            step: CardActivationStep.Pin,
            cards: [deadPhysical, virtualCardWithPin],
          }),
        );
        const { result } = await renderHook(() => useCardActivation());

        expect(result.current.place).toBe(CardActivationStep.OfferOtherWay);

        result.current.resume();
        expect(mockNavigate).toHaveBeenCalledWith('cardActivationOrderOfferScreen');
      });

      it(`still asks for the PIN of a virtual card under a ${status} physical one`, async () => {
        const deadPhysical = { ...physicalCard, id: 'card-dead', status };
        answerWith(dataWith({ step: CardActivationStep.Pin, cards: [deadPhysical, virtualCard] }));
        const { result } = await renderHook(() => useCardActivation());

        expect(result.current.place).toBe(CardActivationStep.Pin);
      });
    }

    for (const status of [CardStatus.Failed, CardStatus.Canceled]) {
      it(`leaves an open activation unknown when its only card is ${status}`, async () => {
        const deadPhysical = { ...physicalCard, id: 'card-dead', status };
        answerWith(dataWith({ step: CardActivationStep.Pin, cards: [deadPhysical] }));
        const { result } = await renderHook(() => useCardActivation());

        expect(result.current.isPending).toBe(false);
        expect(result.current.place).toBeUndefined();

        result.current.resume();
        expect(mockNavigate).toHaveBeenCalledWith('cardDashboardScreen');
      });
    }

    it('leaves an open activation unknown before the member has any card', async () => {
      answerWith(dataWith({ step: CardActivationStep.Pin, cards: [] }));
      const { result } = await renderHook(() => useCardActivation());

      expect(result.current.isPending).toBe(false);
      expect(result.current.place).toBeUndefined();
    });

    it('keeps a completed activation complete with no card left', async () => {
      answerWith(dataWith({ setupCompletedAt: '2026-11-20T00:00:00Z', cards: [] }));
      const { result } = await renderHook(() => useCardActivation());

      expect(result.current.isComplete).toBe(true);
      expect(result.current.place).toBe('DONE');
    });

    it('is complete once the setup has a date', async () => {
      answerWith(dataWith({ setupCompletedAt: '2026-11-20T00:00:00Z' }));
      const { result } = await renderHook(() => useCardActivation());

      expect(result.current.isComplete).toBe(true);
      expect(result.current.isPending).toBe(false);
      expect(result.current.place).toBe('DONE');
    });
  });

  describe('resume', () => {
    it("opens the screen of the member's place", async () => {
      answerWith(dataWith({ step: CardActivationStep.TopUp, cards: [virtualCardWithPin] }));
      const { result } = await renderHook(() => useCardActivation());

      await act(() => result.current.resume());

      expect(mockNavigate).toHaveBeenCalledWith('cardActivationTopUpScreen');
    });

    it('opens the wallet offer for a member who ordered the physical card first', async () => {
      answerWith(
        dataWith({
          step: CardActivationStep.OfferOtherWay,
          cards: [{ ...physicalCard, pinSetAt: '2026-11-02T00:00:00Z' }, virtualCard],
        }),
      );
      const { result } = await renderHook(() => useCardActivation());

      await act(() => result.current.resume());

      expect(mockNavigate).toHaveBeenCalledWith('cardActivationWalletOfferScreen');
    });

    it('opens the dashboard with the activation unknown', async () => {
      answerWith(undefined);
      const { result } = await renderHook(() => useCardActivation());

      await act(() => result.current.resume());

      expect(mockNavigate).toHaveBeenCalledWith('cardDashboardScreen');
    });
  });

  describe('redirect', () => {
    it("replaces only the asking screen with the member's place", async () => {
      answerWith(dataWith({ step: CardActivationStep.OfferOtherWay, cards: [virtualCardWithPin] }));
      const { result } = await renderHook(() => useCardActivation());

      await act(() => result.current.redirect());

      expect(mockReplace).toHaveBeenCalledWith('cardActivationOrderOfferScreen');
      expect(mockDispatch).not.toHaveBeenCalled();
    });

    it('sends the member once, however often it is asked', async () => {
      answerWith(dataWith());
      const { result } = await renderHook(() => useCardActivation());

      await act(() => {
        result.current.redirect();
        result.current.redirect();
      });

      expect(mockReplace).toHaveBeenCalledTimes(1);
    });

    it('falls back to the dashboard with the activation unknown', async () => {
      answerWith(undefined);
      const { result } = await renderHook(() => useCardActivation());

      await act(() => result.current.redirect());

      expect(mockReplace).toHaveBeenCalledWith('cardDashboardScreen');
      expect(mockDispatch).not.toHaveBeenCalled();
    });
  });
});

describe("useCardActivation's steps", () => {
  beforeEach(resetMocks);

  describe('moveOn', () => {
    it('keeps a skipped step under the next one', async () => {
      answerWith(dataWith());
      const { result } = await renderHook(() => useCardActivation());

      await act(async () => {
        await result.current.moveOn(CardActivationStep.Activated);
      });

      const action = resetOn(['Primary', 'cardOnboardingApprovedScreen']);
      expect(routeNamesOf(action)).toEqual([
        'Primary',
        'cardOnboardingApprovedScreen',
        'cardCreatePinScreen',
      ]);
    });

    it('counts what the member just did before the cards are read again', async () => {
      answerWith(dataWith({ step: CardActivationStep.Pin }));
      const { result } = await renderHook(() => useCardActivation());

      await act(async () => {
        await result.current.moveOn(CardActivationStep.Pin, { isPinSet: true });
      });

      const action = resetOn(['Primary', 'cardOnboardingApprovedScreen', 'cardCreatePinScreen']);
      expect(routeNamesOf(action)).toEqual([
        'Primary',
        'cardOnboardingApprovedScreen',
        'cardActivationOrderOfferScreen',
      ]);
    });

    it('goes on to the PIN once the wallet took the card', async () => {
      answerWith(dataWith());
      const { result } = await renderHook(() => useCardActivation());

      await act(async () => {
        await result.current.moveOn(CardActivationStep.Activated, { isWalletAdded: true });
      });

      const action = resetOn(['Primary', 'cardOnboardingApprovedScreen']);
      expect(routeNamesOf(action)).toEqual(['Primary', 'cardCreatePinScreen']);
    });

    it('falls back to the dashboard with the activation unknown', async () => {
      answerWith(undefined);
      const { result } = await renderHook(() => useCardActivation());

      await act(async () => {
        await result.current.moveOn(CardActivationStep.Activated);
      });

      expect(mockReplace).toHaveBeenCalledWith('cardDashboardScreen');
    });

    it('waits for the first read before moving on from a step skipped meanwhile', async () => {
      answerWith(undefined, true);
      const { result, rerender } = await renderHook(() => useCardActivation());
      let moving: Promise<void> = Promise.resolve();

      await act(() => {
        moving = result.current.moveOn(CardActivationStep.Activated);
      });
      expect(mockDispatch).not.toHaveBeenCalled();
      expect(mockReplace).not.toHaveBeenCalled();

      answerWith(dataWith());
      await rerender({});
      await act(async () => {
        await moving;
      });

      const action = resetOn(['Primary', 'cardOnboardingApprovedScreen']);
      expect(routeNamesOf(action)).toEqual([
        'Primary',
        'cardOnboardingApprovedScreen',
        'cardCreatePinScreen',
      ]);
      expect(mockReplace).not.toHaveBeenCalled();
    });

    /** A second tap on the step while the first waits on the read. */
    it('moves on once when the step is taken again while the first read is out', async () => {
      answerWith(undefined, true);
      const { result, rerender } = await renderHook(() => useCardActivation());
      let first: Promise<void> = Promise.resolve();
      let second: Promise<void> = Promise.resolve();

      await act(() => {
        first = result.current.moveOn(CardActivationStep.Activated);
        second = result.current.moveOn(CardActivationStep.Activated);
      });
      expect(result.current.isMovingOn).toBe(true);

      answerWith(dataWith());
      await rerender({});
      await act(async () => {
        await Promise.all([first, second]);
      });

      expect(mockDispatch).toHaveBeenCalledTimes(1);
      expect(result.current.isMovingOn).toBe(false);
    });

    it('goes on through the activation after a PIN set while the first read is out', async () => {
      answerWith(undefined, true);
      const { result, rerender } = await renderHook(() => useCardActivation());
      let moving: Promise<void> = Promise.resolve();

      await act(() => {
        moving = result.current.moveOn(
          CardActivationStep.Pin,
          { isPinSet: true },
          { outsideFlow: 'cardSettingsScreen' },
        );
      });
      expect(mockNavigate).not.toHaveBeenCalled();

      answerWith(dataWith({ step: CardActivationStep.Pin }));
      await rerender({});
      await act(async () => {
        await moving;
      });

      expect(mockNavigate).not.toHaveBeenCalled();
      const action = resetOn(['Primary', 'cardOnboardingApprovedScreen', 'cardCreatePinScreen']);
      expect(routeNamesOf(action)).toEqual([
        'Primary',
        'cardOnboardingApprovedScreen',
        'cardActivationOrderOfferScreen',
      ]);
    });

    it.each([
      ['unknown', undefined],
      ['complete', dataWith({ setupCompletedAt: '2026-11-20T10:00:00Z' })],
    ])('goes back to the card settings with the activation %s', async (_, data) => {
      answerWith(data);
      const { result } = await renderHook(() => useCardActivation());

      await act(async () => {
        await result.current.moveOn(
          CardActivationStep.Pin,
          { isPinSet: true },
          { outsideFlow: 'cardSettingsScreen' },
        );
      });

      expect(mockNavigate).toHaveBeenCalledWith('cardSettingsScreen');
      expect(mockDispatch).not.toHaveBeenCalled();
    });

    it('stays wherever the member went when they left before the read answered', async () => {
      answerWith(undefined, true);
      const { result, rerender } = await renderHook(() => useCardActivation());
      let moving: Promise<void> = Promise.resolve();

      await act(() => {
        moving = result.current.moveOn(CardActivationStep.Activated);
      });
      mockIsFocused = false;
      answerWith(dataWith());
      await rerender({});
      await act(async () => {
        await moving;
      });

      expect(mockDispatch).not.toHaveBeenCalled();
      expect(mockReplace).not.toHaveBeenCalled();
    });
  });

  describe('showOrderPlaced', () => {
    const orderPlaced = {
      title: 'Your physical card is on the way!',
      subtitle: 'Order submitted',
      buttonLabel: 'Create PIN',
      navigateTo: 'cardCreatePinScreen' as const,
      iconName: 'delivery' as const,
      lastFour: '2121',
      cardId: 'card-physical',
    };

    it('shows the confirmation with the steps the order settled gone', async () => {
      answerWith(dataWith());
      const { result } = await renderHook(() => useCardActivation());

      await act(async () => {
        await result.current.showOrderPlaced(orderPlaced);
      });

      const action = resetOn(['Primary', 'cardOnboardingApprovedScreen', 'orderCardScreen']);
      expect(routeNamesOf(action)).toEqual(['Primary', 'cardStatusScreen']);
      expect(action.payload.routes[1].params).toBe(orderPlaced);
    });

    it('replaces the order with the confirmation with the activation unknown', async () => {
      answerWith(undefined);
      const { result } = await renderHook(() => useCardActivation());

      await act(async () => {
        await result.current.showOrderPlaced(orderPlaced);
      });

      expect(mockReplace).toHaveBeenCalledWith('cardStatusScreen', orderPlaced);
    });

    it('replaces the order with the confirmation once the activation is complete', async () => {
      answerWith(dataWith({ setupCompletedAt: '2026-11-20T10:00:00Z' }));
      const { result } = await renderHook(() => useCardActivation());

      await act(async () => {
        await result.current.showOrderPlaced(orderPlaced);
      });

      expect(mockReplace).toHaveBeenCalledWith('cardStatusScreen', orderPlaced);
      expect(mockDispatch).not.toHaveBeenCalled();
    });

    it('waits for the first read before showing the confirmation', async () => {
      answerWith(undefined, true);
      const { result, rerender } = await renderHook(() => useCardActivation());
      let showing: Promise<void> = Promise.resolve();

      await act(() => {
        showing = result.current.showOrderPlaced(orderPlaced);
      });
      expect(mockReplace).not.toHaveBeenCalled();

      answerWith(dataWith());
      await rerender({});
      await act(async () => {
        await showing;
      });

      const action = resetOn(['Primary', 'cardOnboardingApprovedScreen', 'orderCardScreen']);
      expect(routeNamesOf(action)).toEqual(['Primary', 'cardStatusScreen']);
      expect(mockReplace).not.toHaveBeenCalled();
    });

    it('shows nothing once the member left the order', async () => {
      answerWith(dataWith());
      mockIsFocused = false;
      const { result } = await renderHook(() => useCardActivation());

      await act(async () => {
        await result.current.showOrderPlaced(orderPlaced);
      });

      expect(mockDispatch).not.toHaveBeenCalled();
      expect(mockReplace).not.toHaveBeenCalled();
    });
  });

  describe('complete', () => {
    it('completes the activation and opens the dashboard alone', async () => {
      answerWith(dataWith({ step: CardActivationStep.TopUp, cards: [virtualCardWithPin] }));
      const { result } = await renderHook(() => useCardActivation());

      await act(async () => {
        await result.current.complete();
      });

      expect(mockComplete).toHaveBeenCalledTimes(1);
      const action = resetOn([
        'Primary',
        'cardActivationOrderOfferScreen',
        'cardActivationTopUpScreen',
      ]);
      expect(routeNamesOf(action)).toEqual(['Primary', 'cardDashboardScreen']);
    });

    it('opens the way the member chose over the dashboard', async () => {
      answerWith(dataWith({ step: CardActivationStep.TopUp, cards: [virtualCardWithPin] }));
      const { result } = await renderHook(() => useCardActivation());

      await act(async () => {
        await result.current.complete({
          chosenWay: { name: 'conversionDetails', params: { destination: CARD } },
        });
      });

      const action = resetOn(['Primary', 'cardActivationTopUpScreen']);
      expect(routeNamesOf(action)).toEqual(['Primary', 'cardDashboardScreen', 'conversionDetails']);
      expect(action.payload.routes[2].params).toEqual({ destination: CARD });
      expect(action.payload.index).toBe(2);
    });

    it('opens the chosen way over the dashboard with the activation unknown', async () => {
      answerWith(undefined);
      const { result } = await renderHook(() => useCardActivation());

      await act(async () => {
        await result.current.complete({
          chosenWay: { name: 'conversionDetails', params: { destination: CARD } },
        });
      });

      const action = resetOn(['Primary', 'cardActivationTopUpScreen']);
      expect(routeNamesOf(action)).toEqual(['Primary', 'cardDashboardScreen', 'conversionDetails']);
      expect(action.payload.routes[2].params).toEqual({ destination: CARD });
      expect(mockReplace).not.toHaveBeenCalled();
    });

    it('opens nothing more when the completion fails', async () => {
      answerWith(dataWith({ step: CardActivationStep.TopUp, cards: [virtualCardWithPin] }));
      mockComplete.mockRejectedValue(new Error('Card service unavailable'));
      const { result } = await renderHook(() => useCardActivation());

      await act(async () => {
        await result.current.complete({
          chosenWay: { name: 'conversionDetails', params: { destination: CARD } },
        });
      });

      expect(mockDispatch).not.toHaveBeenCalled();
      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('stays on the step and says why when the completion fails', async () => {
      answerWith(dataWith({ step: CardActivationStep.TopUp, cards: [virtualCardWithPin] }));
      mockComplete.mockRejectedValue(new Error('Card service unavailable'));
      const { result } = await renderHook(() => useCardActivation());

      await act(async () => {
        await result.current.complete();
      });

      expect(mockToastShow).toHaveBeenCalledWith({
        message: 'Card service unavailable',
        LL: mockLL,
      });
      expect(mockDispatch).not.toHaveBeenCalled();
    });

    it('falls back to a generic message for a failure without one', async () => {
      answerWith(dataWith({ step: CardActivationStep.TopUp, cards: [virtualCardWithPin] }));
      mockComplete.mockRejectedValue('offline');
      const { result } = await renderHook(() => useCardActivation());

      await act(async () => {
        await result.current.complete();
      });

      expect(mockToastShow).toHaveBeenCalledWith({
        message: 'Something went wrong',
        LL: mockLL,
      });
    });

    it.each([
      ['not read yet', true],
      ['unknown', false],
    ])(
      'leaves no flow screen behind the dashboard with the activation %s',
      async (_, isReading) => {
        answerWith(undefined, isReading);
        const { result } = await renderHook(() => useCardActivation());

        await act(async () => {
          await result.current.complete();
        });

        const action = resetOn([
          'Primary',
          'cardOnboardingApprovedScreen',
          'cardActivationOrderOfferScreen',
          'cardActivationTopUpScreen',
        ]);
        expect(routeNamesOf(action)).toEqual(['Primary', 'cardDashboardScreen']);
        expect(mockReplace).not.toHaveBeenCalled();
      },
    );

    it('completes once while a completion is out', async () => {
      answerWith(dataWith({ step: CardActivationStep.TopUp, cards: [virtualCardWithPin] }));
      let answer: (value: { data: object }) => void = () => undefined;
      mockComplete.mockReturnValue(
        new Promise((resolve) => {
          answer = resolve;
        }),
      );
      const { result } = await renderHook(() => useCardActivation());

      await act(async () => {
        const first = result.current.complete();
        const second = result.current.complete();
        answer({ data: {} });
        await Promise.all([first, second]);
      });

      expect(mockComplete).toHaveBeenCalledTimes(1);
      expect(mockDispatch).toHaveBeenCalledTimes(1);
    });

    it.each([
      ['closed the flow', (leave: { unmount: () => Promise<void> }) => leave.unmount()],
      [
        'opened another screen over the step',
        () => {
          mockIsFocused = false;
        },
      ],
    ])(
      'keeps the member where they went when they %s before the completion answered',
      async (_, leaveStep) => {
        answerWith(dataWith({ step: CardActivationStep.TopUp, cards: [virtualCardWithPin] }));
        let answer: (value: { data: object }) => void = () => undefined;
        mockComplete.mockReturnValue(
          new Promise((resolve) => {
            answer = resolve;
          }),
        );
        const hook = await renderHook(() => useCardActivation());
        let completing: Promise<void> = Promise.resolve();

        await act(() => {
          completing = hook.result.current.complete();
        });
        mockIsFocused = false;
        await leaveStep(hook);
        await act(async () => {
          answer({ data: {} });
          await completing;
        });

        expect(mockComplete).toHaveBeenCalledTimes(1);
        expect(mockDispatch).not.toHaveBeenCalled();
      },
    );

    it('only leaves an activation already complete, with nothing written again', async () => {
      answerWith(
        dataWith({
          step: CardActivationStep.TopUp,
          cards: [virtualCardWithPin],
          setupCompletedAt: '2026-11-20T10:00:00Z',
        }),
      );
      mockIsFocused = false;
      const { result } = await renderHook(() =>
        useCardActivation({ step: CardActivationStep.TopUp }),
      );
      mockIsFocused = true;

      await act(async () => {
        await result.current.complete();
      });

      expect(mockComplete).not.toHaveBeenCalled();
      expect(mockDispatch).toHaveBeenCalledTimes(1);
      expect(routeNamesOf(resetOn(['Primary', 'cardActivationTopUpScreen']))).toEqual([
        'Primary',
        'cardDashboardScreen',
      ]);
    });

    it("leaves once when the completion's answer comes back as a read", async () => {
      answerWith(dataWith({ step: CardActivationStep.TopUp, cards: [virtualCardWithPin] }));
      const { result, rerender } = await renderHook(() =>
        useCardActivation({ step: CardActivationStep.TopUp }),
      );

      await act(async () => {
        await result.current.complete();
      });
      answerWith(
        dataWith({
          step: CardActivationStep.TopUp,
          cards: [virtualCardWithPin],
          setupCompletedAt: '2026-11-20T10:00:00Z',
        }),
      );
      await rerender({});

      expect(mockComplete).toHaveBeenCalledTimes(1);
      expect(mockDispatch).toHaveBeenCalledTimes(1);
    });

    it('tells while the completion is out', async () => {
      mockIsCompleting = true;
      answerWith(dataWith({ step: CardActivationStep.TopUp, cards: [virtualCardWithPin] }));
      const { result } = await renderHook(() => useCardActivation());

      expect(result.current.isCompleting).toBe(true);
    });
  });

  describe('the activation in the cache', () => {
    const activation = {
      __typename: 'CardActivation' as const,
      step: CardActivationStep.Pin,
      setupCompletedAt: null,
    };

    it("writes the answer of a step update onto the member's account", async () => {
      answerWith(dataWith());
      await renderHook(() => useCardActivation());
      const cache = fakeCache();

      mockStepUpdateOptions?.update(cache, {
        data: { cardActivationStepUpdate: activation },
      });

      expect(cache.identify).toHaveBeenCalledWith({
        __typename: 'ConsumerAccount',
        id: 'acct-1',
      });
      expect(cache.writeFragment).toHaveBeenCalledWith({
        id: 'ConsumerAccount:acct-1',
        fragment: CardActivationOnAccountFragmentDoc,
        data: { __typename: 'ConsumerAccount', cardActivation: activation },
      });
    });

    it("writes the answer of the completion onto the member's account", async () => {
      answerWith(dataWith());
      await renderHook(() => useCardActivation());
      const cache = fakeCache();
      const completed = { ...activation, setupCompletedAt: '2026-11-24T00:00:00Z' };

      mockCompleteOptions?.update(cache, { data: { cardActivationComplete: completed } });

      expect(cache.writeFragment).toHaveBeenCalledWith(
        expect.objectContaining({
          data: { __typename: 'ConsumerAccount', cardActivation: completed },
        }),
      );
    });

    it('writes nothing without an answer or an account', async () => {
      answerWith(undefined);
      await renderHook(() => useCardActivation());
      const cache = fakeCache();

      mockStepUpdateOptions?.update(cache, { data: null });
      mockCompleteOptions?.update(cache, { data: null });
      mockStepUpdateOptions?.update(cache, {
        data: { cardActivationStepUpdate: activation },
      });

      expect(cache.writeFragment).not.toHaveBeenCalled();
    });
  });

  describe('a step screen in front', () => {
    it("brings the member's step to the screen they are on", async () => {
      answerWith(dataWith({ step: CardActivationStep.TopUp, cards: [virtualCardWithPin] }));
      await renderHook(() => useCardActivation({ step: CardActivationStep.OfferOtherWay }));

      expect(mockUpdateStep).toHaveBeenCalledWith({
        variables: { input: { step: CardActivationStep.OfferOtherWay } },
      });
    });

    it("leaves the step alone when it already is the screen's", async () => {
      answerWith(dataWith({ step: CardActivationStep.TopUp, cards: [virtualCardWithPin] }));
      await renderHook(() => useCardActivation({ step: CardActivationStep.TopUp }));

      expect(mockUpdateStep).not.toHaveBeenCalled();
      expect(mockDispatch).not.toHaveBeenCalled();
    });

    it('sends the member on from a step already behind them', async () => {
      answerWith(dataWith({ cards: [physicalCard, virtualCard] }));
      await renderHook(() => useCardActivation({ step: CardActivationStep.Activated }));

      expect(mockUpdateStep).not.toHaveBeenCalled();
      expect(mockReplace).toHaveBeenCalledWith('cardCreatePinScreen');
    });

    it('does nothing while the screen is not in front', async () => {
      mockIsFocused = false;
      answerWith(dataWith({ step: CardActivationStep.TopUp, cards: [virtualCardWithPin] }));
      await renderHook(() => useCardActivation({ step: CardActivationStep.OfferOtherWay }));

      answerWith(dataWith({ cards: [physicalCard, virtualCard] }));
      await renderHook(() => useCardActivation({ step: CardActivationStep.Activated }));

      expect(mockUpdateStep).not.toHaveBeenCalled();
      expect(mockReplace).not.toHaveBeenCalled();
    });

    it('leaves the flow from the top-up once it comes back with the activation complete', async () => {
      answerWith(dataWith({ step: CardActivationStep.TopUp, cards: [virtualCardWithPin] }));
      let answer: (value: { data: object }) => void = () => undefined;
      mockComplete.mockReturnValue(
        new Promise((resolve) => {
          answer = resolve;
        }),
      );
      const { result, rerender } = await renderHook(() =>
        useCardActivation({ step: CardActivationStep.TopUp }),
      );
      let completing: Promise<void> = Promise.resolve();

      await act(() => {
        completing = result.current.complete();
      });
      mockIsFocused = false;
      await rerender({});
      await act(async () => {
        answer({ data: {} });
        await completing;
      });
      answerWith(
        dataWith({
          step: CardActivationStep.TopUp,
          cards: [virtualCardWithPin],
          setupCompletedAt: '2026-11-20T10:00:00Z',
        }),
      );
      await rerender({});
      expect(mockDispatch).not.toHaveBeenCalled();

      mockIsFocused = true;
      await rerender({});
      await act(async () => {
        await result.current.complete();
      });

      expect(mockComplete).toHaveBeenCalledTimes(1);
      expect(mockDispatch).toHaveBeenCalledTimes(1);
      expect(routeNamesOf(resetOn(['Primary', 'cardActivationTopUpScreen']))).toEqual([
        'Primary',
        'cardDashboardScreen',
      ]);
    });

    it('does nothing out of the flow', async () => {
      answerWith(dataWith({ setupCompletedAt: '2026-11-20T00:00:00Z' }));
      await renderHook(() => useCardActivation({ step: CardActivationStep.Pin }));

      expect(mockUpdateStep).not.toHaveBeenCalled();
      expect(mockDispatch).not.toHaveBeenCalled();
    });

    it('does nothing for a screen that is no step', async () => {
      answerWith(dataWith({ step: CardActivationStep.TopUp, cards: [virtualCardWithPin] }));
      await renderHook(() => useCardActivation());

      expect(mockUpdateStep).not.toHaveBeenCalled();
      expect(mockDispatch).not.toHaveBeenCalled();
    });

    it('reports a step it could not record, and tries again on the next focus', async () => {
      const failure = new Error('Card service unavailable');
      mockUpdateStep.mockRejectedValue(failure);
      answerWith(dataWith({ step: CardActivationStep.TopUp, cards: [virtualCardWithPin] }));

      const { rerender } = await renderHook(() =>
        useCardActivation({ step: CardActivationStep.OfferOtherWay }),
      );
      await act(async () => {});

      expect(mockRecordAppError).toHaveBeenCalledWith(failure);

      mockIsFocused = false;
      await rerender({});
      mockIsFocused = true;
      await rerender({});
      await act(async () => {});

      expect(mockUpdateStep).toHaveBeenCalledTimes(2);
    });

    it('records the step once while the write is out', async () => {
      let answer: (value: { data: object }) => void = () => undefined;
      mockUpdateStep.mockReturnValue(
        new Promise((resolve) => {
          answer = resolve;
        }),
      );
      answerWith(dataWith({ step: CardActivationStep.TopUp, cards: [virtualCardWithPin] }));
      const { rerender } = await renderHook(() =>
        useCardActivation({ step: CardActivationStep.OfferOtherWay }),
      );

      mockIsFocused = false;
      await rerender({});
      mockIsFocused = true;
      await rerender({});
      await act(async () => {
        answer({ data: {} });
      });

      expect(mockUpdateStep).toHaveBeenCalledTimes(1);
    });
  });
});

describe('useCardActivation with a first read that gives no answer', () => {
  beforeEach(() => {
    resetMocks();
    jest.useFakeTimers();
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  const orderPlaced = {
    title: 'Your physical card is on the way!',
    subtitle: 'Order submitted',
    buttonLabel: 'Create PIN',
    navigateTo: 'cardCreatePinScreen' as const,
    iconName: 'delivery' as const,
    lastFour: '2121',
    cardId: 'card-physical',
  };

  it('stops waiting in time, asks the read again and tells the member', async () => {
    answerWith(undefined, true);
    const { result } = await renderHook(() => useCardActivation());
    let moving: Promise<void> = Promise.resolve();

    await act(() => {
      moving = result.current.moveOn(CardActivationStep.Pin, { isPinSet: true });
    });
    await act(async () => {
      jest.advanceTimersByTime(ACTIVATION_READ_WAIT_MS - 1);
    });
    expect(mockToastShow).not.toHaveBeenCalled();

    await act(async () => {
      jest.advanceTimersByTime(1);
      await moving;
    });

    expect(mockRefetch).toHaveBeenCalled();
    expect(mockToastShow).toHaveBeenCalledWith({
      message: "We couldn't load your card setup",
      LL: mockLL,
    });
    expect(mockDispatch).not.toHaveBeenCalled();
    expect(mockReplace).not.toHaveBeenCalled();
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('moves on once, when the member tries again after the late answer', async () => {
    answerWith(undefined, true);
    const { result, rerender } = await renderHook(() => useCardActivation());
    let moving: Promise<void> = Promise.resolve();

    await act(() => {
      moving = result.current.moveOn(CardActivationStep.Pin, { isPinSet: true });
    });
    await act(async () => {
      jest.advanceTimersByTime(ACTIVATION_READ_WAIT_MS);
      await moving;
    });
    answerWith(dataWith({ step: CardActivationStep.Pin }));
    await rerender({});
    expect(mockDispatch).not.toHaveBeenCalled();

    await act(async () => {
      await result.current.moveOn(CardActivationStep.Pin, { isPinSet: true });
    });

    expect(mockDispatch).toHaveBeenCalledTimes(1);
    expect(routeNamesOf(resetOn(['Primary', 'cardCreatePinScreen']))).toEqual([
      'Primary',
      'cardActivationOrderOfferScreen',
    ]);
  });

  it('tells nothing once the member left before the wait ran out', async () => {
    answerWith(undefined, true);
    const { result } = await renderHook(() => useCardActivation());
    let moving: Promise<void> = Promise.resolve();

    await act(() => {
      moving = result.current.moveOn(CardActivationStep.Activated);
    });
    mockIsFocused = false;
    await act(async () => {
      jest.advanceTimersByTime(ACTIVATION_READ_WAIT_MS);
      await moving;
    });

    expect(mockToastShow).not.toHaveBeenCalled();
    expect(mockDispatch).not.toHaveBeenCalled();
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('reports a read asked again that fails', async () => {
    const failure = new Error('Network request failed');
    mockRefetch.mockRejectedValue(failure);
    answerWith(undefined, true);
    const { result } = await renderHook(() => useCardActivation());
    let moving: Promise<void> = Promise.resolve();

    await act(() => {
      moving = result.current.moveOn(CardActivationStep.Activated);
    });
    await act(async () => {
      jest.advanceTimersByTime(ACTIVATION_READ_WAIT_MS);
      await moving;
    });

    expect(mockRecordAppError).toHaveBeenCalledWith(failure);
  });

  it('keeps the order placed and shows its confirmation once the member tries again', async () => {
    answerWith(undefined, true);
    const { result, rerender } = await renderHook(() => useCardActivation());
    let showing: Promise<void> = Promise.resolve();

    await act(() => {
      showing = result.current.showOrderPlaced(orderPlaced);
    });
    await act(async () => {
      jest.advanceTimersByTime(ACTIVATION_READ_WAIT_MS);
      await showing;
    });

    expect(mockToastShow).toHaveBeenCalledTimes(1);
    expect(mockReplace).not.toHaveBeenCalled();
    expect(mockDispatch).not.toHaveBeenCalled();

    answerWith(dataWith());
    await rerender({});
    await act(async () => {
      await result.current.showOrderPlaced(orderPlaced);
    });

    expect(mockDispatch).toHaveBeenCalledTimes(1);
    const action = resetOn(['Primary', 'cardOnboardingApprovedScreen', 'orderCardScreen']);
    expect(routeNamesOf(action)).toEqual(['Primary', 'cardStatusScreen']);
  });

  /** A screen that only waits on the first read, the dashboard or Top up's Skip, calls
   *  no step: the read itself says when it stalled. */
  it('says the first read stalled once it gives no answer in time, and asks it again', async () => {
    answerWith(undefined, true);
    const { result, rerender } = await renderHook(() => useCardActivation());
    expect(result.current.isReadStalled).toBe(false);

    await act(async () => {
      jest.advanceTimersByTime(ACTIVATION_READ_WAIT_MS - 1);
    });
    expect(result.current.isReadStalled).toBe(false);
    await act(async () => {
      jest.advanceTimersByTime(1);
    });

    expect(result.current.isReadStalled).toBe(true);
    expect(result.current.isWaiting).toBe(true);
    expect(mockRefetch).toHaveBeenCalledTimes(1);

    answerWith(dataWith());
    await rerender({});
    expect(result.current.isReadStalled).toBe(false);
  });

  it("reads again on a step's retry, telling the member", async () => {
    answerWith(undefined, true);
    const { result } = await renderHook(() => useCardActivation());

    await act(() => result.current.retryRead());

    expect(mockRefetch).toHaveBeenCalledTimes(1);
    expect(mockToastShow).toHaveBeenCalledWith({
      message: "We couldn't load your card setup",
      LL: mockLL,
    });
  });
});

/** The first read failed with no account to write the completion onto. */
describe('useCardActivation completing with no account read', () => {
  beforeEach(resetMocks);

  it('leaves the flow once the top-up comes back after a completion answered while covered, completing once', async () => {
    answerWith(undefined);
    let answer: (value: { data: object }) => void = () => undefined;
    mockComplete.mockReturnValue(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    const { result, rerender } = await renderHook(() =>
      useCardActivation({ step: CardActivationStep.TopUp }),
    );
    let completing: Promise<void> = Promise.resolve();

    await act(() => {
      completing = result.current.complete();
    });
    mockIsFocused = false;
    await rerender({});
    await act(async () => {
      answer({ data: {} });
      await completing;
    });
    expect(mockDispatch).not.toHaveBeenCalled();

    mockIsFocused = true;
    await rerender({});
    expect(mockDispatch).toHaveBeenCalledTimes(1);

    await act(async () => {
      await result.current.complete();
    });

    expect(mockComplete).toHaveBeenCalledTimes(1);
    expect(mockDispatch).toHaveBeenCalledTimes(1);
  });
});

describe('useCardActivation completing with a way chosen', () => {
  beforeEach(resetMocks);

  it("opens the chosen way even when the completion's answer is read back before it returns", async () => {
    answerWith(dataWith({ step: CardActivationStep.TopUp, cards: [virtualCardWithPin] }));
    let answer: (value: { data: object }) => void = () => undefined;
    mockComplete.mockReturnValue(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    const { result, rerender } = await renderHook(() =>
      useCardActivation({ step: CardActivationStep.TopUp }),
    );
    let completing: Promise<void> = Promise.resolve();

    await act(() => {
      completing = result.current.complete({
        chosenWay: { name: 'conversionDetails', params: { destination: CARD } },
      });
    });
    answerWith(
      dataWith({
        step: CardActivationStep.TopUp,
        cards: [virtualCardWithPin],
        setupCompletedAt: '2026-11-20T10:00:00Z',
      }),
    );
    await rerender({});
    await act(async () => {
      answer({ data: {} });
      await completing;
    });

    expect(mockDispatch).toHaveBeenCalledTimes(1);
    expect(routeNamesOf(resetOn(['Primary', 'cardActivationTopUpScreen']))).toEqual([
      'Primary',
      'cardDashboardScreen',
      'conversionDetails',
    ]);
  });

  /** Something covered Top Up, the lock screen after a while away, as the completion
   *  answered: the way the member chose opens once Top Up is back in view. */
  it('opens the chosen way once the step comes back after a completion answered while covered', async () => {
    answerWith(dataWith({ step: CardActivationStep.TopUp, cards: [virtualCardWithPin] }));
    let answer: (value: { data: object }) => void = () => undefined;
    mockComplete.mockReturnValue(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    const { result, rerender } = await renderHook(() =>
      useCardActivation({ step: CardActivationStep.TopUp }),
    );
    let completing: Promise<void> = Promise.resolve();

    await act(() => {
      completing = result.current.complete({
        chosenWay: { name: 'conversionDetails', params: { destination: CARD } },
      });
    });
    mockIsFocused = false;
    await rerender({});
    await act(async () => {
      answer({ data: {} });
      await completing;
    });
    answerWith(
      dataWith({
        step: CardActivationStep.TopUp,
        cards: [virtualCardWithPin],
        setupCompletedAt: '2026-11-20T10:00:00Z',
      }),
    );
    await rerender({});
    expect(mockDispatch).not.toHaveBeenCalled();

    mockIsFocused = true;
    await rerender({});

    expect(mockComplete).toHaveBeenCalledTimes(1);
    expect(mockDispatch).toHaveBeenCalledTimes(1);
    const action = resetOn(['Primary', 'cardActivationTopUpScreen']);
    expect(routeNamesOf(action)).toEqual(['Primary', 'cardDashboardScreen', 'conversionDetails']);
    expect(action.payload.routes[2].params).toEqual({ destination: CARD });
  });
});
