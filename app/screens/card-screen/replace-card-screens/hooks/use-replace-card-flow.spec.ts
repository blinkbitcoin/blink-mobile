import { CardStatus } from '@app/graphql/generated';
import type { FlowLockDecisionEvent } from '@app/screens/card-screen/replace-card-screens/flow-lock-machine';
import { CardStatusChange } from '@app/screens/card-screen/replace-card-screens/hooks/use-lock-card';
import {
  forgetFlowLock,
  PREVIOUS_DECISION_WAIT_MS,
  Step,
  useReplaceCardFlow,
} from '@app/screens/card-screen/replace-card-screens/hooks/use-replace-card-flow';
import type { ShippingAddress } from '@app/screens/card-screen/types';
import { act, renderHook } from '@testing-library/react-native';

/** A lost or stolen decision, which means to keep the card locked. */
const LOST = true;

const CHANGE_SENT: FlowLockDecisionEvent = { type: 'CHANGE_SENT' };
const LOCK_LANDED: FlowLockDecisionEvent = {
  type: 'CHANGE_ANSWERED',
  change: CardStatusChange.Done,
  isLockedOnceDone: true,
};
const UNLOCK_LANDED: FlowLockDecisionEvent = {
  type: 'CHANGE_ANSWERED',
  change: CardStatusChange.Done,
  isLockedOnceDone: false,
};

type Flow = ReturnType<typeof useReplaceCardFlow>;

/** Records what a decision's lock or unlock left, as the screen does. */
const recordInDecision = (flow: Flow, ...events: FlowLockDecisionEvent[]) =>
  flow.queueFlowLockDecision(LOST, async ({ record }) => events.forEach(record));

const mockAddListener = jest.fn();
const mockNavigate = jest.fn();

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({
    navigate: mockNavigate,
    addListener: mockAddListener,
  }),
}));

const mockAddress: ShippingAddress = {
  firstName: 'Satoshi',
  lastName: 'Nakamoto',
  line1: '123 Main Street',
  line2: 'Apt 4B',
  city: 'New York',
  region: 'NY',
  postalCode: '10001',
  countryCode: 'US',
};

jest.mock('@app/utils/address-metadata', () => ({
  getRegionsByCountry: () => [{ value: 'AL', label: 'Alabama' }],
}));

jest.mock('@app/hooks/use-device-location', () => ({
  __esModule: true,
  default: () => ({ countryCode: 'US', loading: false }),
}));

const renderPhysicalFlow = async () =>
  renderHook(() =>
    useReplaceCardFlow({
      cardId: 'card-123',
      isVirtualCard: false,
      initialAddress: mockAddress,
    }),
  );

const renderVirtualFlow = async () =>
  renderHook(() =>
    useReplaceCardFlow({
      cardId: 'card-123',
      isVirtualCard: true,
      initialAddress: mockAddress,
    }),
  );

/** The back gesture or button, as react-navigation sends it. */
const backEvent = () => ({
  preventDefault: jest.fn(),
  data: { action: { type: 'GO_BACK' } },
});

describe('useReplaceCardFlow', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockAddListener.mockReturnValue(jest.fn());
  });

  describe('initial state', () => {
    it('starts at ReportIssue step', async () => {
      const { result } = await renderPhysicalFlow();

      expect(result.current.currentStep).toBe('ReportIssue');
    });

    it('has stepNumber 1', async () => {
      const { result } = await renderPhysicalFlow();

      expect(result.current.stepNumber).toBe(1);
    });

    it('has totalSteps 3 for physical card', async () => {
      const { result } = await renderPhysicalFlow();

      expect(result.current.totalSteps).toBe(3);
    });

    it('orders ReportIssue, Delivery, Confirm for a physical card', async () => {
      const { result } = await renderPhysicalFlow();

      expect(result.current.stepOrder).toEqual([Step.ReportIssue, Step.Delivery, Step.Confirm]);
      expect(Step).toEqual({
        ReportIssue: 'ReportIssue',
        Delivery: 'Delivery',
        Confirm: 'Confirm',
      });
    });

    it('orders ReportIssue, Confirm for a virtual card', async () => {
      const { result } = await renderVirtualFlow();

      expect(result.current.stepOrder).toEqual([Step.ReportIssue, Step.Confirm]);
    });

    it('has totalSteps 2 for virtual card', async () => {
      const { result } = await renderVirtualFlow();

      expect(result.current.totalSteps).toBe(2);
    });

    it('has null selectedIssue', async () => {
      const { result } = await renderPhysicalFlow();

      expect(result.current.state.selectedIssue).toBeNull();
    });

    /** The courier is the only delivery offered, so it starts chosen. */
    it('starts with the courier chosen', async () => {
      const { result } = await renderPhysicalFlow();

      expect(result.current.state.selectedDelivery).toBe('courier');
    });

    /** The KYC address is a choice, unticked by default (D42, D123). */
    it('starts without the KYC address chosen', async () => {
      const { result } = await renderPhysicalFlow();

      expect(result.current.state.useKycAddress).toBe(false);
    });

    /** A new address, never the one on file: only the cardholder's name carries over. */
    it("starts the address form with the cardholder's name and empty lines", async () => {
      const { result } = await renderPhysicalFlow();

      expect(result.current.state.customAddress).toEqual({
        firstName: 'Satoshi',
        lastName: 'Nakamoto',
        line1: '',
        line2: '',
        city: '',
        region: 'AL',
        postalCode: '',
        countryCode: 'US',
      });
    });
  });

  describe('setSelectedIssue', () => {
    it('sets lost issue', async () => {
      const { result } = await renderPhysicalFlow();

      await act(() => {
        result.current.setSelectedIssue('lost');
      });

      expect(result.current.state.selectedIssue).toBe('lost');
    });

    it('sets stolen issue', async () => {
      const { result } = await renderPhysicalFlow();

      await act(() => {
        result.current.setSelectedIssue('stolen');
      });

      expect(result.current.state.selectedIssue).toBe('stolen');
    });

    it('sets damaged issue', async () => {
      const { result } = await renderPhysicalFlow();

      await act(() => {
        result.current.setSelectedIssue('damaged');
      });

      expect(result.current.state.selectedIssue).toBe('damaged');
    });
  });

  /** Lost and stolen lock the card before the request; the flow keeps whether it did,
   *  so it undoes only its own lock. */
  describe("the flow's own lock", () => {
    it('starts with no lock of its own', async () => {
      const { result } = await renderPhysicalFlow();

      expect(result.current.state.isLockedByFlow).toBe(false);
    });

    /** Leaving the screen and coming back still knows the lock is the flow's. */
    it('remembers its lock when the screen is opened again', async () => {
      const first = await renderHook(() =>
        useReplaceCardFlow({
          cardId: 'card-left',
          isVirtualCard: false,
          initialAddress: mockAddress,
        }),
      );
      await act(() => recordInDecision(first.result.current, LOCK_LANDED));
      await first.unmount();

      const second = await renderHook(() =>
        useReplaceCardFlow({
          cardId: 'card-left',
          isVirtualCard: false,
          initialAddress: mockAddress,
        }),
      );

      expect(second.result.current.state.isLockedByFlow).toBe(true);
    });

    it('forgets its lock once the request goes', async () => {
      const first = await renderHook(() =>
        useReplaceCardFlow({
          cardId: 'card-sent',
          isVirtualCard: false,
          initialAddress: mockAddress,
        }),
      );
      await act(() => recordInDecision(first.result.current, LOCK_LANDED));
      await act(() => {
        first.result.current.completeFlow();
      });
      await first.unmount();

      const second = await renderHook(() =>
        useReplaceCardFlow({
          cardId: 'card-sent',
          isVirtualCard: false,
          initialAddress: mockAddress,
        }),
      );

      expect(second.result.current.state.isLockedByFlow).toBe(false);
    });

    it('keeps that it locked the card, then that it unlocked it', async () => {
      const { result } = await renderPhysicalFlow();

      await act(() => recordInDecision(result.current, LOCK_LANDED));
      expect(result.current.state.isLockedByFlow).toBe(true);

      await act(() => recordInDecision(result.current, UNLOCK_LANDED));
      expect(result.current.state.isLockedByFlow).toBe(false);
    });

    /** The card was seen unlocked, so a later freeze is the member's own. */
    it('forgets its lock once the card is seen unlocked, and keeps a change still unconfirmed', async () => {
      const { result } = await renderHook(() =>
        useReplaceCardFlow({
          cardId: 'card-seen-unlocked',
          isVirtualCard: false,
          initialAddress: mockAddress,
        }),
      );
      await act(() => recordInDecision(result.current, LOCK_LANDED, CHANGE_SENT));

      await act(() => result.current.markFlowLockGone());

      expect(result.current.readFlowLock()).toEqual({
        isLocked: false,
        isUnconfirmed: true,
      });
    });
  });

  /** What the flow knows of its lock outlives the screen, so a screen opened again finds
   *  a lock or a change of the flow's that is still unconfirmed or still on its way. */
  describe("the flow's lock on the card", () => {
    const renderFlowFor = (cardId: string) =>
      renderHook(() =>
        useReplaceCardFlow({ cardId, isVirtualCard: false, initialAddress: mockAddress }),
      );

    it("keeps a change it couldn't confirm when the screen is opened again", async () => {
      const first = await renderFlowFor('card-unconfirmed');
      await act(() => recordInDecision(first.result.current, CHANGE_SENT));
      await first.unmount();

      const second = await renderFlowFor('card-unconfirmed');

      expect(second.result.current.readFlowLock()).toEqual({
        isLocked: false,
        isUnconfirmed: true,
      });
    });

    it("forgets its lock and a change it couldn't confirm once the member freezes or unfreezes the card", async () => {
      const { result } = await renderFlowFor('card-taken-over');
      await act(() => recordInDecision(result.current, LOCK_LANDED, CHANGE_SENT));
      expect(result.current.state.isLockedByFlow).toBe(true);

      await act(() => forgetFlowLock('card-taken-over'));

      expect(result.current.state.isLockedByFlow).toBe(false);
      expect(result.current.readFlowLock()).toEqual({
        isLocked: false,
        isUnconfirmed: false,
      });
    });

    it('follows a lock that lands from a screen left since', async () => {
      const first = await renderFlowFor('card-landing');
      const second = await renderFlowFor('card-landing');
      const leftScreen = first.result.current;
      await first.unmount();

      await act(() => recordInDecision(leftScreen, LOCK_LANDED));

      expect(second.result.current.state.isLockedByFlow).toBe(true);
    });

    it("runs a decision only after the card's previous one, from a screen left since", async () => {
      const order: string[] = [];
      let finishFirst: () => void = () => {};
      const first = await renderFlowFor('card-queued');
      const firstDecision = first.result.current.queueFlowLockDecision(
        LOST,
        () =>
          new Promise<void>((resolve) => {
            finishFirst = () => {
              order.push('first');
              resolve();
            };
          }),
      );
      await first.unmount();

      const second = await renderFlowFor('card-queued');
      const secondDecision = second.result.current.queueFlowLockDecision(LOST, async () => {
        order.push('second');
      });
      await Promise.resolve();
      expect(order).toEqual([]);

      finishFirst();
      await Promise.all([firstDecision, secondDecision]);

      expect(order).toEqual(['first', 'second']);
    });

    it('goes on with the next decision after one that fails', async () => {
      const { result } = await renderFlowFor('card-failed-decision');
      const failed = result.current.queueFlowLockDecision(LOST, async () => {
        throw new Error('read failed');
      });
      const next = result.current.queueFlowLockDecision(LOST, async () => 'decided');

      await expect(failed).rejects.toThrow('read failed');
      await expect(next).resolves.toBe('decided');
    });

    /** The member froze or unfroze the card while the flow's change was on its way: what
     *  that change leaves no longer speaks for the card, which is the member's now. */
    it('drops what a decision leaves once the member takes the card over during it', async () => {
      const { result } = await renderFlowFor('card-frozen-meanwhile');
      let finishDecision: () => void = () => {};
      const decision = result.current.queueFlowLockDecision(
        LOST,
        ({ record }) =>
          new Promise<void>((resolve) => {
            finishDecision = () => {
              record(LOCK_LANDED);
              resolve();
            };
          }),
      );
      await Promise.resolve();

      await act(() => forgetFlowLock('card-frozen-meanwhile'));
      await act(async () => {
        finishDecision();
        await decision;
      });

      expect(result.current.state.isLockedByFlow).toBe(false);
    });

    it('tells a decision whether another one for the card ran first', async () => {
      const { result } = await renderFlowFor('card-after-another');
      const first = result.current.queueFlowLockDecision(
        LOST,
        async ({ isAfterAnother }) => isAfterAnother,
      );
      const second = result.current.queueFlowLockDecision(
        LOST,
        async ({ isAfterAnother }) => isAfterAnother,
      );

      await expect(first).resolves.toBe(false);
      await expect(second).resolves.toBe(true);
    });

    it("doesn't hold another card's decision", async () => {
      const { result } = await renderFlowFor('card-busy');
      result.current.queueFlowLockDecision(LOST, () => new Promise<void>(() => {}));
      const other = await renderFlowFor('card-free');

      await expect(
        other.result.current.queueFlowLockDecision(LOST, async () => 'decided'),
      ).resolves.toBe('decided');
    });
  });

  /** A request the network never answers can't hold the card's decisions for good: once
   *  the previous decision has run for the wait, the next one goes on. */
  describe('a decision that never finishes', () => {
    const renderFlowFor = (cardId: string) =>
      renderHook(() =>
        useReplaceCardFlow({ cardId, isVirtualCard: false, initialAddress: mockAddress }),
      );
    /** Lets queued decisions begin and register their waits. */
    const settle = () => act(async () => {});
    const advance = (ms: number) =>
      act(async () => {
        jest.advanceTimersByTime(ms);
      });
    const never = () => new Promise<void>(() => {});

    beforeEach(() => {
      jest.useFakeTimers();
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    it('goes on after the wait, and marks nothing the stuck decision never sent', async () => {
      const first = await renderFlowFor('card-stuck-read');
      first.result.current.queueFlowLockDecision(LOST, never);
      await first.unmount();
      const second = await renderFlowFor('card-stuck-read');
      let hasRun = false;
      second.result.current.queueFlowLockDecision(LOST, async () => {
        hasRun = true;
      });
      await settle();

      await advance(PREVIOUS_DECISION_WAIT_MS - 1);
      expect(hasRun).toBe(false);
      await advance(1);

      expect(hasRun).toBe(true);
      expect(second.result.current.readFlowLock().isUnconfirmed).toBe(false);
    });

    /** A lock it sent may still land after the next decision went on, so what it leaves
     *  only says the card needs reading. */
    it('keeps only that the card needs reading from a decision the next one stopped waiting for', async () => {
      const { result } = await renderFlowFor('card-overtaken');
      let answerLate: () => void = () => {};
      result.current.queueFlowLockDecision(LOST, async ({ record }) => {
        record(CHANGE_SENT);
        await new Promise<void>((resolve) => {
          answerLate = resolve;
        });
        record(LOCK_LANDED);
      });
      recordInDecision(result.current, { type: 'CARD_READ', status: CardStatus.Active });
      await settle();
      await advance(PREVIOUS_DECISION_WAIT_MS);
      expect(result.current.readFlowLock()).toEqual({
        isLocked: false,
        isUnconfirmed: false,
      });

      await act(async () => answerLate());

      expect(result.current.readFlowLock()).toEqual({
        isLocked: false,
        isUnconfirmed: true,
      });
    });

    /** The wait runs from when the previous decision began, so one queued behind a
     *  decision that is itself still waiting doesn't start alongside it once that one
     *  runs: the second begins 30 seconds after it was queued, the third only 30 seconds
     *  after the second began, not 30 seconds after the third was queued. */
    it('counts the wait from when the previous decision began', async () => {
      const { result } = await renderFlowFor('card-chain');
      const started: string[] = [];
      result.current.queueFlowLockDecision(LOST, never);
      await settle();
      await advance(20_000);
      result.current.queueFlowLockDecision(LOST, async () => {
        started.push('second');
        await never();
      });
      await settle();
      await advance(5_000);
      result.current.queueFlowLockDecision(LOST, async () => {
        started.push('third');
      });
      await settle();

      await advance(PREVIOUS_DECISION_WAIT_MS - 5_000);
      expect(started).toEqual(['second']);
      await advance(PREVIOUS_DECISION_WAIT_MS - 1);
      expect(started).toEqual(['second']);
      await advance(1);

      expect(started).toEqual(['second', 'third']);
    });
  });

  describe('setSelectedDelivery', () => {
    it('sets the chosen delivery', async () => {
      const { result } = await renderPhysicalFlow();

      await act(() => {
        result.current.setSelectedDelivery('snailMail');
      });

      expect(result.current.state.selectedDelivery).toBe('snailMail');
    });
  });

  describe('toggleUseKycAddress', () => {
    it('chooses the KYC address, then lets it go', async () => {
      const { result } = await renderPhysicalFlow();

      await act(() => {
        result.current.toggleUseKycAddress();
      });
      expect(result.current.state.useKycAddress).toBe(true);

      await act(() => {
        result.current.toggleUseKycAddress();
      });
      expect(result.current.state.useKycAddress).toBe(false);
    });
  });

  describe('setCustomAddress', () => {
    it('updates custom address', async () => {
      const { result } = await renderPhysicalFlow();

      const newAddress: ShippingAddress = {
        firstName: 'Joe',
        lastName: 'Nakamoto',
        line1: '456 Oak Avenue',
        line2: '',
        city: 'Austin',
        region: 'TX',
        postalCode: '73301',
        countryCode: 'US',
      };

      await act(() => {
        result.current.setCustomAddress(newAddress);
      });

      expect(result.current.state.customAddress).toEqual(newAddress);
    });
  });

  describe('goToNextStep - physical', () => {
    it('advances from ReportIssue to Delivery', async () => {
      const { result } = await renderPhysicalFlow();

      await act(() => {
        result.current.goToNextStep();
      });

      expect(result.current.currentStep).toBe('Delivery');
      expect(result.current.stepNumber).toBe(2);
    });

    it('advances from Delivery to Confirm', async () => {
      const { result } = await renderPhysicalFlow();

      await act(() => {
        result.current.goToNextStep();
      });

      await act(() => {
        result.current.goToNextStep();
      });

      expect(result.current.currentStep).toBe('Confirm');
      expect(result.current.stepNumber).toBe(3);
    });

    it('does not advance past Confirm', async () => {
      const { result } = await renderPhysicalFlow();

      await act(() => {
        result.current.goToNextStep();
      });

      await act(() => {
        result.current.goToNextStep();
      });

      await act(() => {
        result.current.goToNextStep();
      });

      expect(result.current.currentStep).toBe('Confirm');
      expect(result.current.stepNumber).toBe(3);
    });
  });

  describe('goToNextStep - virtual', () => {
    it('advances from ReportIssue to Confirm (skips Delivery)', async () => {
      const { result } = await renderVirtualFlow();

      await act(() => {
        result.current.goToNextStep();
      });

      expect(result.current.currentStep).toBe('Confirm');
      expect(result.current.stepNumber).toBe(2);
    });

    it('does not advance past Confirm', async () => {
      const { result } = await renderVirtualFlow();

      await act(() => {
        result.current.goToNextStep();
      });

      await act(() => {
        result.current.goToNextStep();
      });

      expect(result.current.currentStep).toBe('Confirm');
      expect(result.current.stepNumber).toBe(2);
    });
  });

  describe('completeFlow', () => {
    it('lets the screen be removed without stepping back once complete', async () => {
      const { result } = await renderPhysicalFlow();

      await act(() => {
        result.current.goToNextStep();
        result.current.goToNextStep();
      });
      await act(() => {
        result.current.completeFlow();
      });

      const listener = mockAddListener.mock.calls[mockAddListener.mock.calls.length - 1][1];
      const event = { preventDefault: jest.fn() };

      await act(() => {
        listener(event);
      });

      expect(event.preventDefault).not.toHaveBeenCalled();
      expect(result.current.currentStep).toBe('Confirm');
      expect(result.current.stepNumber).toBe(3);
    });
  });

  describe('navigation listener', () => {
    it('registers beforeRemove listener', async () => {
      await renderPhysicalFlow();

      expect(mockAddListener).toHaveBeenCalledWith('beforeRemove', expect.any(Function));
    });

    it('returns unsubscribe function', async () => {
      const unsubscribe = jest.fn();
      mockAddListener.mockReturnValue(unsubscribe);

      const { unmount } = await renderPhysicalFlow();

      await unmount();

      expect(unsubscribe).toHaveBeenCalled();
    });

    it('prevents back at Delivery (physical), goes to ReportIssue', async () => {
      const { result } = await renderPhysicalFlow();

      await act(() => {
        result.current.goToNextStep();
      });

      expect(result.current.currentStep).toBe('Delivery');

      const listener = mockAddListener.mock.calls[mockAddListener.mock.calls.length - 1][1];
      const event = backEvent();

      await act(() => {
        listener(event);
      });

      expect(event.preventDefault).toHaveBeenCalled();
      expect(result.current.currentStep).toBe('ReportIssue');
    });

    it('prevents back at Confirm (virtual), goes to ReportIssue', async () => {
      const { result } = await renderVirtualFlow();

      await act(() => {
        result.current.goToNextStep();
      });

      expect(result.current.currentStep).toBe('Confirm');

      const listener = mockAddListener.mock.calls[mockAddListener.mock.calls.length - 1][1];
      const event = backEvent();

      await act(() => {
        listener(event);
      });

      expect(event.preventDefault).toHaveBeenCalled();
      expect(result.current.currentStep).toBe('ReportIssue');
    });

    /** A finished top-up resets the stack to Home: the flow lets it through instead of
     *  stepping back, or the reset would be undone. */
    it('lets a reset through at Confirm without stepping back', async () => {
      const { result } = await renderPhysicalFlow();

      await act(() => {
        result.current.goToNextStep();
        result.current.goToNextStep();
      });

      const listener = mockAddListener.mock.calls[mockAddListener.mock.calls.length - 1][1];
      const event = { preventDefault: jest.fn(), data: { action: { type: 'RESET' } } };

      await act(() => {
        listener(event);
      });

      expect(event.preventDefault).not.toHaveBeenCalled();
      expect(result.current.currentStep).toBe('Confirm');
    });

    it('steps back for POP as for GO_BACK', async () => {
      const { result } = await renderPhysicalFlow();

      await act(() => {
        result.current.goToNextStep();
      });

      const listener = mockAddListener.mock.calls[mockAddListener.mock.calls.length - 1][1];
      const event = { preventDefault: jest.fn(), data: { action: { type: 'POP' } } };

      await act(() => {
        listener(event);
      });

      expect(event.preventDefault).toHaveBeenCalled();
      expect(result.current.currentStep).toBe('ReportIssue');
    });

    it('does not prevent back at ReportIssue', async () => {
      await renderPhysicalFlow();

      const listener = mockAddListener.mock.calls[0][1];
      const event = backEvent();

      await act(() => {
        listener(event);
      });

      expect(event.preventDefault).not.toHaveBeenCalled();
    });
  });

  describe('multi-step flow', () => {
    it('physical: progresses through all 3 steps', async () => {
      const { result } = await renderPhysicalFlow();

      expect(result.current.currentStep).toBe('ReportIssue');
      expect(result.current.stepNumber).toBe(1);

      await act(() => {
        result.current.setSelectedIssue('lost');
        result.current.goToNextStep();
      });

      expect(result.current.currentStep).toBe('Delivery');
      expect(result.current.stepNumber).toBe(2);
      expect(result.current.state.selectedIssue).toBe('lost');

      await act(() => {
        result.current.goToNextStep();
      });

      expect(result.current.currentStep).toBe('Confirm');
      expect(result.current.stepNumber).toBe(3);
      expect(result.current.state.selectedDelivery).toBe('courier');
    });

    it('virtual: progresses through 2 steps (skips Delivery)', async () => {
      const { result } = await renderVirtualFlow();

      expect(result.current.currentStep).toBe('ReportIssue');
      expect(result.current.stepNumber).toBe(1);

      await act(() => {
        result.current.setSelectedIssue('stolen');
        result.current.goToNextStep();
      });

      expect(result.current.currentStep).toBe('Confirm');
      expect(result.current.stepNumber).toBe(2);
      expect(result.current.state.selectedIssue).toBe('stolen');
    });
  });
});

/** A late answer of a decision the next one overtook is reconciled against the card's
 *  latest decision. */
describe('useReplaceCardFlow reconciling an overtaken decision', () => {
  const renderFlowFor = (cardId: string) =>
    renderHook(() =>
      useReplaceCardFlow({ cardId, isVirtualCard: false, initialAddress: mockAddress }),
    );
  const settle = () => act(async () => {});
  const advance = (ms: number) =>
    act(async () => {
      jest.advanceTimersByTime(ms);
    });
  const never = () => new Promise<void>(() => {});

  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  /** A newer lost or stolen decision means to keep the card locked, so a late answer of
   *  the one it stopped waiting for is reconciled against it. */
  it("tells an overtaken decision the card's latest one means to lock it, until the member takes it over", async () => {
    const { result } = await renderFlowFor('card-latest-intent');
    let answerLate: () => void = () => {};
    let isLockWanted: () => boolean = () => false;
    let isOvertaken: () => boolean = () => false;
    result.current.queueFlowLockDecision(!LOST, async (decision) => {
      isLockWanted = decision.isLockWanted;
      isOvertaken = decision.isOvertaken;
      await new Promise<void>((resolve) => {
        answerLate = resolve;
      });
    });
    await settle();
    expect(isLockWanted()).toBe(false);
    result.current.queueFlowLockDecision(LOST, async () => undefined);
    await settle();
    await advance(PREVIOUS_DECISION_WAIT_MS);

    expect(isOvertaken()).toBe(true);
    expect(isLockWanted()).toBe(true);

    forgetFlowLock('card-latest-intent');
    expect(isLockWanted()).toBe(false);
    await act(async () => answerLate());
  });

  it('keeps a lock sent again from an overtaken decision, but not once the member took the card over', async () => {
    const { result } = await renderFlowFor('card-lock-again');
    let lockAgain: (event: FlowLockDecisionEvent) => void = () => {};
    result.current.queueFlowLockDecision(LOST, async (decision) => {
      lockAgain = decision.recordLockAgain;
      await never();
    });
    await settle();
    result.current.queueFlowLockDecision(LOST, async () => undefined);
    await settle();
    await advance(PREVIOUS_DECISION_WAIT_MS);

    await act(() => lockAgain(LOCK_LANDED));
    expect(result.current.readFlowLock()).toEqual({
      isLocked: true,
      isUnconfirmed: false,
    });

    forgetFlowLock('card-lock-again');
    await act(() => lockAgain(CHANGE_SENT));
    expect(result.current.readFlowLock()).toEqual({
      isLocked: false,
      isUnconfirmed: false,
    });
  });

  /** The request's reason still stands once it goes: the member didn't take the card
   *  over. */
  it('keeps meaning to lock the card once a lost request goes, so a late unlock is still locked again', async () => {
    const { result } = await renderFlowFor('card-request-gone');
    let isLockWanted: () => boolean = () => false;
    result.current.queueFlowLockDecision(!LOST, async (decision) => {
      isLockWanted = decision.isLockWanted;
      await never();
    });
    await settle();
    result.current.queueFlowLockDecision(LOST, async ({ record }) => {
      record(LOCK_LANDED);
    });
    await settle();
    await advance(PREVIOUS_DECISION_WAIT_MS);

    await act(() => result.current.completeFlow());

    expect(isLockWanted()).toBe(true);
    expect(result.current.readFlowLock()).toEqual({
      isLocked: false,
      isUnconfirmed: false,
    });
  });
});
