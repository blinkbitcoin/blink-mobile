import { WalletEligibility } from '@app/screens/card-screen/types';
import {
  nextStepAfterRecord,
  nextWatchStep,
  PENDING_WALLET_RECHECK_MS,
  PENDING_WALLET_WATCH_MS,
  WatchStep,
  watchPendingToken,
} from '@app/screens/card-screen/utils/wallet-token-watch';
import { it } from '@jest/globals';

const mockCheckWalletEligibility = jest.fn();
jest.mock('@app/screens/card-screen/utils/wallet-provisioning', () => ({
  checkWalletEligibility: (...args: readonly unknown[]) => mockCheckWalletEligibility(...args),
}));

describe('nextWatchStep', () => {
  it.each([WalletEligibility.Checking, WalletEligibility.Pending, WalletEligibility.Error])(
    'looks again after %s while the watch runs',
    (answer) => {
      expect(nextWatchStep(answer, false)).toBe(WatchStep.LookAgain);
    },
  );

  it.each([WalletEligibility.Checking, WalletEligibility.Pending, WalletEligibility.Error])(
    'gives up after %s once the watch ran out',
    (answer) => {
      expect(nextWatchStep(answer, true)).toBe(WatchStep.GiveUp);
    },
  );

  it.each([false, true])(
    'records a card the wallet holds, whether or not the watch ran out (%s)',
    (hasRunOut) => {
      expect(nextWatchStep(WalletEligibility.AlreadyHeld, hasRunOut)).toBe(WatchStep.Record);
    },
  );

  it.each([
    [WalletEligibility.Eligible, false],
    [WalletEligibility.Eligible, true],
    [WalletEligibility.Unavailable, false],
    [WalletEligibility.Unavailable, true],
  ])('tells the answer %s (ran out: %s)', (answer, hasRunOut) => {
    expect(nextWatchStep(answer, hasRunOut)).toBe(WatchStep.Tell);
  });
});

describe('nextStepAfterRecord', () => {
  it.each([
    [false, false, WatchStep.Tell],
    [false, true, WatchStep.Tell],
    [true, false, WatchStep.RecordAgain],
    [true, true, WatchStep.GiveUp],
  ])('turned away: %s, ran out: %s, goes on to %s', (isTurnedAway, hasRunOut, step) => {
    expect(nextStepAfterRecord(isTurnedAway, hasRunOut)).toBe(step);
  });
});

describe('watchPendingToken', () => {
  let cardCount = 0;
  const newCard = () => {
    cardCount += 1;
    return { cardId: `watched-card-${cardCount}`, lastFour: '4242' };
  };
  const lookAgain = async () => {
    jest.advanceTimersByTime(PENDING_WALLET_RECHECK_MS);
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  };

  const recordNothing = jest.fn(async () => ({ isTurnedAway: false }));

  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('records a card the wallet comes to hold before telling anyone', async () => {
    const order: string[] = [];
    const record = jest.fn(async () => {
      order.push('record');
      return { isTurnedAway: false };
    });
    const listener = jest.fn((news: { kind: string }) => order.push(news.kind));
    mockCheckWalletEligibility.mockResolvedValue(WalletEligibility.AlreadyHeld);

    watchPendingToken(newCard(), record, listener);
    await lookAgain();

    expect(order).toEqual(['recording', 'record', 'answered']);
    expect(listener).toHaveBeenCalledWith({
      kind: 'answered',
      answer: WalletEligibility.AlreadyHeld,
    });
  });

  it('runs one watch per card, and tells every screen that listens', async () => {
    const card = newCard();
    const record = jest.fn(async () => ({ isTurnedAway: false }));
    const first = jest.fn();
    const second = jest.fn();
    mockCheckWalletEligibility.mockResolvedValue(WalletEligibility.Eligible);

    watchPendingToken(card, record, first);
    watchPendingToken(card, record, second);
    await lookAgain();

    expect(mockCheckWalletEligibility).toHaveBeenCalledTimes(1);
    expect(first).toHaveBeenCalledWith({
      kind: 'answered',
      answer: WalletEligibility.Eligible,
    });
    expect(second).toHaveBeenCalledWith({
      kind: 'answered',
      answer: WalletEligibility.Eligible,
    });
    expect(record).not.toHaveBeenCalled();
  });

  it('goes on for a screen that stopped listening, and records the card', async () => {
    const record = jest.fn(async () => ({ isTurnedAway: false }));
    const listener = jest.fn();
    mockCheckWalletEligibility.mockResolvedValue(WalletEligibility.Pending);

    const stopListening = watchPendingToken(newCard(), record, listener);
    stopListening();
    await lookAgain();
    mockCheckWalletEligibility.mockResolvedValue(WalletEligibility.AlreadyHeld);
    await lookAgain();

    expect(record).toHaveBeenCalledTimes(1);
    expect(listener).not.toHaveBeenCalled();
  });

  it('keeps looking through a check that fails', async () => {
    const listener = jest.fn();
    mockCheckWalletEligibility.mockRejectedValueOnce(new Error('wallet unreachable'));
    mockCheckWalletEligibility.mockResolvedValue(WalletEligibility.Unavailable);

    watchPendingToken(newCard(), recordNothing, listener);
    await lookAgain();
    expect(listener).not.toHaveBeenCalled();
    await lookAgain();

    expect(listener).toHaveBeenCalledWith({
      kind: 'answered',
      answer: WalletEligibility.Unavailable,
    });
  });

  it('tells the wallet could not say once it runs out, and starts again for the next screen', async () => {
    const card = newCard();
    const listener = jest.fn();
    mockCheckWalletEligibility.mockResolvedValue(WalletEligibility.Pending);

    watchPendingToken(card, recordNothing, listener);
    jest.advanceTimersByTime(PENDING_WALLET_WATCH_MS);
    await lookAgain();

    expect(listener).toHaveBeenCalledWith({
      kind: 'answered',
      answer: WalletEligibility.Error,
    });

    mockCheckWalletEligibility.mockClear().mockResolvedValue(WalletEligibility.Eligible);
    const next = jest.fn();
    watchPendingToken(card, recordNothing, next);
    await lookAgain();

    expect(mockCheckWalletEligibility).toHaveBeenCalledTimes(1);
    expect(next).toHaveBeenCalledWith({
      kind: 'answered',
      answer: WalletEligibility.Eligible,
    });
  });

  it('tells the screens it looks again once a record is turned away as busy', async () => {
    const news: string[] = [];
    const record = jest
      .fn()
      .mockResolvedValueOnce({ isTurnedAway: true })
      .mockResolvedValue({ isTurnedAway: false });
    mockCheckWalletEligibility
      .mockResolvedValueOnce(WalletEligibility.AlreadyHeld)
      .mockResolvedValue(WalletEligibility.Error);

    watchPendingToken(newCard(), record, (item) => news.push(item.kind));
    await lookAgain();
    await lookAgain();

    expect(news).toEqual(['recording', 'lookingAgain']);
    expect(record).toHaveBeenCalledTimes(1);
  });

  /** Another card's add held the wallet when this card's token landed. */
  it("records again a card whose record was turned away as busy, and tells once it's recorded", async () => {
    const listener = jest.fn();
    const record = jest
      .fn()
      .mockResolvedValueOnce({ isTurnedAway: true })
      .mockResolvedValue({ isTurnedAway: false });
    mockCheckWalletEligibility.mockResolvedValue(WalletEligibility.AlreadyHeld);

    watchPendingToken(newCard(), record, listener);
    await lookAgain();
    expect(record).toHaveBeenCalledTimes(1);
    expect(listener).not.toHaveBeenCalledWith(expect.objectContaining({ kind: 'answered' }));
    await lookAgain();

    expect(record).toHaveBeenCalledTimes(2);
    expect(listener).toHaveBeenCalledWith({
      kind: 'answered',
      answer: WalletEligibility.AlreadyHeld,
    });
  });
});
