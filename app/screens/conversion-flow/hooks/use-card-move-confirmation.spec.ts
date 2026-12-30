import { act, renderHook } from '@testing-library/react-native';

import { EarlierMoveChoice, useCardMoveConfirmation } from './use-card-move-confirmation';

type Request = { amountSats: number };

const REQUEST: Request = { amountSats: 21420 };

describe('useCardMoveConfirmation', () => {
  it('holds nothing at first', async () => {
    const { result } = await renderHook(() => useCardMoveConfirmation<Request>());

    expect(result.current.confirmation).toBeUndefined();
  });

  it('shows what a held move asks the member', async () => {
    const { result } = await renderHook(() => useCardMoveConfirmation<Request>());

    await act(async () => {
      result.current.hold(
        REQUEST,
        { kind: 'failedDeposit', intentId: 'intent-1' },
        { pendingAmountSats: 5000 },
      );
    });

    expect(result.current.confirmation).toEqual({ pendingAmountSats: 5000 });
  });

  it('asks with nothing more when the move held says nothing more', async () => {
    const { result } = await renderHook(() => useCardMoveConfirmation<Request>());

    await act(async () => {
      result.current.hold(REQUEST, { kind: 'unreadable' });
    });

    expect(result.current.confirmation).toEqual({});
  });

  it('hands the held move back once, with what the member confirmed, when they send it', async () => {
    const { result } = await renderHook(() => useCardMoveConfirmation<Request>());
    const acknowledgement = {
      kind: 'earlierWithdrawal',
      idempotencyKey: 'key-0',
      choice: EarlierMoveChoice.Replace,
    } as const;
    await act(async () => {
      result.current.hold(REQUEST, acknowledgement, { earlierAmountSats: 1000 });
    });

    let released: ReturnType<typeof result.current.release>;
    await act(async () => {
      released = result.current.release();
    });

    expect(released).toEqual({
      request: REQUEST,
      acknowledgement,
      confirmation: { earlierAmountSats: 1000 },
    });
    expect(result.current.confirmation).toBeUndefined();
  });

  it('lets the held move go when the member drops it', async () => {
    const { result } = await renderHook(() => useCardMoveConfirmation<Request>());
    await act(async () => {
      result.current.hold(REQUEST, { kind: 'unreadable' });
    });

    await act(async () => {
      result.current.drop();
    });

    expect(result.current.confirmation).toBeUndefined();
    let released: ReturnType<typeof result.current.release>;
    await act(async () => {
      released = result.current.release();
    });
    expect(released).toBeUndefined();
  });
});
