import { CARD_MOVE_TIMEOUT_MS, startCardMoveDeadline } from './card-move';

/** The signal the deadline's requests go out with. */
const signalOf = (context: object): AbortSignal => {
  const [signal] = Object.values(context) as AbortSignal[];
  return signal;
};

describe('startCardMoveDeadline', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('gives the move its time before its requests are given up', () => {
    const deadline = startCardMoveDeadline();

    jest.advanceTimersByTime(CARD_MOVE_TIMEOUT_MS - 1);

    expect(deadline.hasPassed()).toBe(false);
    expect(signalOf(deadline.context).aborted).toBe(false);
  });

  it("gives the move's requests up once its time is over", () => {
    const deadline = startCardMoveDeadline();

    jest.advanceTimersByTime(CARD_MOVE_TIMEOUT_MS);

    expect(deadline.hasPassed()).toBe(true);
    expect(signalOf(deadline.context).aborted).toBe(true);
  });

  it('stops waiting once the move is over', () => {
    const deadline = startCardMoveDeadline();

    deadline.clear();
    jest.advanceTimersByTime(CARD_MOVE_TIMEOUT_MS);

    expect(deadline.hasPassed()).toBe(false);
  });
});
