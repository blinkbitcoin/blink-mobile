import { CardStatus } from '@app/graphql/generated';
import {
  type FlowLock,
  type FlowLockEvent,
  flowLockReducer,
  isSettledByRead,
  NO_FLOW_LOCK,
  nextReportIssueAction,
  ReportIssueAction,
  type ReportIssueView,
  shouldLockAgainAfterLateUnlock,
} from '@app/screens/card-screen/replace-card-screens/flow-lock-machine';
import { CardStatusChange } from '@app/screens/card-screen/replace-card-screens/hooks/use-lock-card';
import { it } from '@jest/globals';

const HELD: FlowLock = { isLocked: true, isUnconfirmed: false };
const SENT_WHILE_FREE: FlowLock = { isLocked: false, isUnconfirmed: true };
const SENT_WHILE_HELD: FlowLock = { isLocked: true, isUnconfirmed: true };

const STATES: Record<string, FlowLock> = {
  'no flow lock': NO_FLOW_LOCK,
  "the flow's lock": HELD,
  'a lock unconfirmed': SENT_WHILE_FREE,
  'an unlock unconfirmed': SENT_WHILE_HELD,
};

const EVENTS: Record<string, FlowLockEvent> = {
  'a read of LOCKED': { type: 'CARD_READ', status: CardStatus.Locked },
  'a read of ACTIVE': { type: 'CARD_READ', status: CardStatus.Active },
  'a read of NOT_ACTIVATED': { type: 'CARD_READ', status: CardStatus.NotActivated },
  'a read of CANCELED': { type: 'CARD_READ', status: CardStatus.Canceled },
  'a read of REQUESTED': { type: 'CARD_READ', status: CardStatus.Requested },
  'a read of FAILED': { type: 'CARD_READ', status: CardStatus.Failed },
  'a read that fails': { type: 'CARD_READ', status: undefined },
  'a change sent': { type: 'CHANGE_SENT' },
  'a lock that lands': {
    type: 'CHANGE_ANSWERED',
    change: CardStatusChange.Done,
    isLockedOnceDone: true,
  },
  'an unlock that lands': {
    type: 'CHANGE_ANSWERED',
    change: CardStatusChange.Done,
    isLockedOnceDone: false,
  },
  'a lock refused': {
    type: 'CHANGE_ANSWERED',
    change: CardStatusChange.Failed,
    isLockedOnceDone: true,
  },
  'an unlock refused': {
    type: 'CHANGE_ANSWERED',
    change: CardStatusChange.Failed,
    isLockedOnceDone: false,
  },
  'a lock whose answer was lost': {
    type: 'CHANGE_ANSWERED',
    change: CardStatusChange.Unconfirmed,
    isLockedOnceDone: true,
  },
  'an unlock whose answer was lost': {
    type: 'CHANGE_ANSWERED',
    change: CardStatusChange.Unconfirmed,
    isLockedOnceDone: false,
  },
  'the card seen unlocked': { type: 'LOCK_GONE' },
  'the member taking the card over': { type: 'RELEASED' },
  "the flow's lock given back by a refused request": { type: 'GIVEN_BACK', flowLock: HELD },
  'no lock given back by a refused request': { type: 'GIVEN_BACK', flowLock: NO_FLOW_LOCK },
};

/** Every state × event: what the flow knows of its lock afterwards. */
const TRANSITIONS: Record<string, Record<string, FlowLock>> = {
  'no flow lock': {
    'a read of LOCKED': NO_FLOW_LOCK,
    'a read of ACTIVE': NO_FLOW_LOCK,
    'a read of NOT_ACTIVATED': NO_FLOW_LOCK,
    'a read of CANCELED': NO_FLOW_LOCK,
    'a read of REQUESTED': NO_FLOW_LOCK,
    'a read of FAILED': NO_FLOW_LOCK,
    'a read that fails': NO_FLOW_LOCK,
    'a change sent': SENT_WHILE_FREE,
    'a lock that lands': HELD,
    'an unlock that lands': NO_FLOW_LOCK,
    'a lock refused': NO_FLOW_LOCK,
    'an unlock refused': NO_FLOW_LOCK,
    'a lock whose answer was lost': SENT_WHILE_FREE,
    'an unlock whose answer was lost': SENT_WHILE_FREE,
    'the card seen unlocked': NO_FLOW_LOCK,
    'the member taking the card over': NO_FLOW_LOCK,
    "the flow's lock given back by a refused request": HELD,
    'no lock given back by a refused request': NO_FLOW_LOCK,
  },
  "the flow's lock": {
    'a read of LOCKED': HELD,
    'a read of ACTIVE': HELD,
    'a read of NOT_ACTIVATED': HELD,
    'a read of CANCELED': HELD,
    'a read of REQUESTED': HELD,
    'a read of FAILED': HELD,
    'a read that fails': HELD,
    'a change sent': SENT_WHILE_HELD,
    'a lock that lands': HELD,
    'an unlock that lands': NO_FLOW_LOCK,
    'a lock refused': HELD,
    'an unlock refused': HELD,
    'a lock whose answer was lost': SENT_WHILE_HELD,
    'an unlock whose answer was lost': SENT_WHILE_HELD,
    'the card seen unlocked': NO_FLOW_LOCK,
    'the member taking the card over': NO_FLOW_LOCK,
    "the flow's lock given back by a refused request": HELD,
    'no lock given back by a refused request': NO_FLOW_LOCK,
  },
  'a lock unconfirmed': {
    'a read of LOCKED': HELD,
    'a read of ACTIVE': NO_FLOW_LOCK,
    'a read of NOT_ACTIVATED': NO_FLOW_LOCK,
    'a read of CANCELED': NO_FLOW_LOCK,
    'a read of REQUESTED': NO_FLOW_LOCK,
    'a read of FAILED': NO_FLOW_LOCK,
    'a read that fails': SENT_WHILE_FREE,
    'a change sent': SENT_WHILE_FREE,
    'a lock that lands': HELD,
    'an unlock that lands': NO_FLOW_LOCK,
    'a lock refused': NO_FLOW_LOCK,
    'an unlock refused': NO_FLOW_LOCK,
    'a lock whose answer was lost': SENT_WHILE_FREE,
    'an unlock whose answer was lost': SENT_WHILE_FREE,
    'the card seen unlocked': SENT_WHILE_FREE,
    'the member taking the card over': NO_FLOW_LOCK,
    "the flow's lock given back by a refused request": HELD,
    'no lock given back by a refused request': NO_FLOW_LOCK,
  },
  'an unlock unconfirmed': {
    'a read of LOCKED': HELD,
    'a read of ACTIVE': NO_FLOW_LOCK,
    'a read of NOT_ACTIVATED': NO_FLOW_LOCK,
    'a read of CANCELED': NO_FLOW_LOCK,
    'a read of REQUESTED': NO_FLOW_LOCK,
    'a read of FAILED': NO_FLOW_LOCK,
    'a read that fails': SENT_WHILE_HELD,
    'a change sent': SENT_WHILE_HELD,
    'a lock that lands': HELD,
    'an unlock that lands': NO_FLOW_LOCK,
    'a lock refused': HELD,
    'an unlock refused': HELD,
    'a lock whose answer was lost': SENT_WHILE_HELD,
    'an unlock whose answer was lost': SENT_WHILE_HELD,
    'the card seen unlocked': SENT_WHILE_FREE,
    'the member taking the card over': NO_FLOW_LOCK,
    "the flow's lock given back by a refused request": HELD,
    'no lock given back by a refused request': NO_FLOW_LOCK,
  },
};

const TRANSITION_CASES = Object.entries(TRANSITIONS).flatMap(([stateName, byEvent]) =>
  Object.entries(byEvent).map(([eventName, expected]) => ({
    stateName,
    eventName,
    expected,
  })),
);

describe('flowLockReducer', () => {
  TRANSITION_CASES.forEach(({ stateName, eventName, expected }) => {
    it(`from ${stateName}, ${eventName} leaves ${JSON.stringify(expected)}`, () => {
      expect(flowLockReducer(STATES[stateName], EVENTS[eventName])).toEqual(expected);
    });
  });

  it('covers every state and event', () => {
    Object.values(TRANSITIONS).forEach((byEvent) => {
      expect(Object.keys(byEvent).sort()).toEqual(Object.keys(EVENTS).sort());
    });
    expect(Object.keys(TRANSITIONS).sort()).toEqual(Object.keys(STATES).sort());
  });
});

/** The screen records a read only when it settles a change of the flow's, so a read of
 *  the decision's own, such as a member's freeze, is never taken for the flow's lock. */
describe('isSettledByRead', () => {
  it('settles a change still unconfirmed once the card is read', () => {
    expect(isSettledByRead(SENT_WHILE_FREE, CardStatus.Locked)).toBe(true);
    expect(isSettledByRead(SENT_WHILE_HELD, CardStatus.Active)).toBe(true);
  });

  it("settles nothing when the card can't be read", () => {
    expect(isSettledByRead(SENT_WHILE_FREE, undefined)).toBe(false);
  });

  it('settles nothing with no change unconfirmed', () => {
    expect(isSettledByRead(NO_FLOW_LOCK, CardStatus.Locked)).toBe(false);
    expect(isSettledByRead(HELD, CardStatus.Active)).toBe(false);
  });
});

const freshStatuses: (CardStatus | null)[] = [...Object.values(CardStatus), null];
const cachedStatuses: (CardStatus | undefined)[] = [...Object.values(CardStatus), undefined];
/** Every view a decision can be in once the card was read, or couldn't be. */
const EVERY_READ_VIEW: ReportIssueView[] = Object.values(STATES).flatMap((flowLock) =>
  [true, false].flatMap((isDamaged) =>
    freshStatuses.flatMap((freshStatus) =>
      cachedStatuses.map((cachedStatus) => ({
        isDamaged,
        flowLock,
        freshStatus,
        cachedStatus,
      })),
    ),
  ),
);

describe('nextReportIssueAction', () => {
  const lost = (view: Partial<ReportIssueView> = {}): ReportIssueView => ({
    isDamaged: false,
    flowLock: NO_FLOW_LOCK,
    ...view,
  });
  const damaged = (view: Partial<ReportIssueView> = {}): ReportIssueView => ({
    isDamaged: true,
    flowLock: NO_FLOW_LOCK,
    ...view,
  });

  describe("with a change of the flow's unconfirmed", () => {
    it('reads the card first, for any reason', () => {
      expect(nextReportIssueAction(lost({ flowLock: SENT_WHILE_FREE }))).toBe(
        ReportIssueAction.ReadCard,
      );
      expect(nextReportIssueAction(damaged({ flowLock: SENT_WHILE_HELD }))).toBe(
        ReportIssueAction.ReadCard,
      );
    });

    it("stops when the card can't be read", () => {
      expect(nextReportIssueAction(lost({ flowLock: SENT_WHILE_FREE, freshStatus: null }))).toBe(
        ReportIssueAction.Stop,
      );
      expect(nextReportIssueAction(damaged({ flowLock: SENT_WHILE_HELD, freshStatus: null }))).toBe(
        ReportIssueAction.Stop,
      );
    });

    /** The read settles the change through the reducer, then the reason decides. */
    it("unlocks for damaged once the read finds the flow's lock landed", () => {
      const flowLock = flowLockReducer(SENT_WHILE_FREE, {
        type: 'CARD_READ',
        status: CardStatus.Locked,
      });

      expect(nextReportIssueAction(damaged({ flowLock, freshStatus: CardStatus.Locked }))).toBe(
        ReportIssueAction.Unlock,
      );
    });

    it("locks for lost once the read finds the flow's unlock landed", () => {
      const flowLock = flowLockReducer(SENT_WHILE_HELD, {
        type: 'CARD_READ',
        status: CardStatus.Active,
      });

      expect(nextReportIssueAction(lost({ flowLock, freshStatus: CardStatus.Active }))).toBe(
        ReportIssueAction.Lock,
      );
    });
  });

  describe('for damaged', () => {
    it("unlocks the flow's lock", () => {
      expect(nextReportIssueAction(damaged({ flowLock: HELD }))).toBe(ReportIssueAction.Unlock);
    });

    it("goes on without the flow's lock, leaving a member's freeze as it is", () => {
      expect(nextReportIssueAction(damaged())).toBe(ReportIssueAction.GoOn);
      expect(nextReportIssueAction(damaged({ cachedStatus: CardStatus.Locked }))).toBe(
        ReportIssueAction.GoOn,
      );
    });
  });

  describe('for lost or stolen', () => {
    /** The member may have unfrozen the card elsewhere since the flow locked it. */
    it('reads the card first even when the flow already holds its lock', () => {
      expect(nextReportIssueAction(lost({ flowLock: HELD }))).toBe(ReportIssueAction.ReadCard);
    });

    it("goes on under the flow's lock once the card reads locked", () => {
      expect(nextReportIssueAction(lost({ flowLock: HELD, freshStatus: CardStatus.Locked }))).toBe(
        ReportIssueAction.GoOn,
      );
    });

    it('locks again a card the flow had locked that reads active', () => {
      expect(nextReportIssueAction(lost({ flowLock: HELD, freshStatus: CardStatus.Active }))).toBe(
        ReportIssueAction.Lock,
      );
    });

    it("asks to try again when only the flow's earlier lock says the unread card is locked", () => {
      expect(nextReportIssueAction(lost({ flowLock: HELD, freshStatus: null }))).toBe(
        ReportIssueAction.Stop,
      );
    });

    it('reads the card before locking it', () => {
      expect(nextReportIssueAction(lost({ cachedStatus: CardStatus.Active }))).toBe(
        ReportIssueAction.ReadCard,
      );
    });

    it('locks an active card', () => {
      expect(nextReportIssueAction(lost({ freshStatus: CardStatus.Active }))).toBe(
        ReportIssueAction.Lock,
      );
    });

    it('leaves a card the member froze, or one not activated yet, as it is', () => {
      [
        CardStatus.Locked,
        CardStatus.NotActivated,
        CardStatus.Canceled,
        CardStatus.Failed,
        CardStatus.Requested,
      ].forEach((freshStatus) => {
        expect(nextReportIssueAction(lost({ freshStatus }))).toBe(ReportIssueAction.GoOn);
      });
    });

    /** What the screen read before may be out of date: only a lock blink-card answers
     *  makes the card safe to go on with. */
    it("asks to try again when only the screen's earlier read says the unread card isn't active", () => {
      expect(
        nextReportIssueAction(lost({ freshStatus: null, cachedStatus: CardStatus.Locked })),
      ).toBe(ReportIssueAction.Stop);
      expect(
        nextReportIssueAction(lost({ freshStatus: null, cachedStatus: CardStatus.NotActivated })),
      ).toBe(ReportIssueAction.Stop);
    });

    it('locks an unread card the screen read before as active', () => {
      expect(
        nextReportIssueAction(lost({ freshStatus: null, cachedStatus: CardStatus.Active })),
      ).toBe(ReportIssueAction.Lock);
    });

    /** After another decision there's no status to fall back to, so a lost card never
     *  stays usable. */
    it("locks a card it can't read at all", () => {
      expect(nextReportIssueAction(lost({ freshStatus: null }))).toBe(ReportIssueAction.Lock);
    });
  });

  /** The screen reads the card at most once per decision, so its loop always ends: once
   *  the card was read, or couldn't be, no view asks for another read. */
  it('never asks for a second read', () => {
    EVERY_READ_VIEW.forEach((view) => {
      expect(nextReportIssueAction(view)).not.toBe(ReportIssueAction.ReadCard);
    });
  });
});

describe('shouldLockAgainAfterLateUnlock', () => {
  it.each([
    [CardStatusChange.Done, true, true],
    [CardStatusChange.Unconfirmed, true, true],
    [CardStatusChange.Failed, true, false],
    [CardStatusChange.Done, false, false],
    [CardStatusChange.Unconfirmed, false, false],
    [CardStatusChange.Failed, false, false],
  ])(
    'an unlock answered %s, with the latest decision meaning to lock: %s, locks again: %s',
    (change, isLockWanted, locksAgain) => {
      expect(shouldLockAgainAfterLateUnlock({ change, isLockWanted })).toBe(locksAgain);
    },
  );
});
