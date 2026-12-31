import { ApolloError } from '@apollo/client';
import { CardReplacementStatus } from '@app/graphql/generated';
import {
  CancelOpenReplacementOutcome,
  type CancelOpenReplacementOutcomeType,
  outcomeOfCancelErrorCode,
  useCancelOpenReplacement,
} from '@app/screens/card-screen/replace-card-screens/hooks/use-cancel-open-replacement';
import {
  forgetUnpaidReplacement,
  keepUnpaidReplacement,
  readUnpaidReplacement,
} from '@app/screens/card-screen/replace-card-screens/hooks/use-pay-replacement';
import { it } from '@jest/globals';
import { act, renderHook } from '@testing-library/react-native';
import { GraphQLError } from 'graphql';

const mockReadOpen = jest.fn();
const mockReadOptions = jest.fn();
const mockCancel = jest.fn();
jest.mock('@app/graphql/generated', () => ({
  ...jest.requireActual('@app/graphql/generated'),
  useCardOpenReplacementLazyQuery: (options: unknown) => {
    mockReadOptions(options);
    return [mockReadOpen, { loading: false }];
  },
  useCardReplacementCancelMutation: () => [mockCancel, { loading: false }],
}));

jest.mock('@app/utils/toast', () => ({
  toastShow: jest.fn(),
}));

type OpenReplacement = { id: string; status: CardReplacementStatus } | null;

const cardsWith = (openReplacement: OpenReplacement) => ({
  data: {
    me: {
      id: 'user-1',
      defaultAccount: {
        id: 'account-1',
        cards: [
          { id: 'card-2', openReplacement: null },
          { id: 'card-1', openReplacement },
        ],
      },
    },
  },
});

const unpaid = { id: 'r-1', status: CardReplacementStatus.Requested };

const canceled = {
  data: { cardReplacementCancel: { id: 'r-1', status: CardReplacementStatus.Canceled } },
};

const refusal = (code: string) => new GraphQLError('refused', { extensions: { code } });

const isStillCurrent = () => true;

const cancelOpen = async () => {
  const { result } = renderHook(() => useCancelOpenReplacement());
  let outcome: CancelOpenReplacementOutcomeType | undefined;
  await act(async () => {
    outcome = await result.current.cancelOpenReplacement('card-1', isStillCurrent);
  });
  return outcome;
};

describe('outcomeOfCancelErrorCode', () => {
  const cases: [unknown, CancelOpenReplacementOutcomeType][] = [
    ['REPLACEMENT_IN_PROGRESS', CancelOpenReplacementOutcome.InProgress],
    ['OPERATION_NOT_PERMITTED', CancelOpenReplacementOutcome.Kept],
    ['REPLACEMENT_NOT_FOUND', CancelOpenReplacementOutcome.Failed],
    [undefined, CancelOpenReplacementOutcome.Failed],
  ];

  cases.forEach(([code, outcome]) => {
    it(`reads ${String(code)} as ${outcome}`, () => {
      expect(outcomeOfCancelErrorCode(code)).toBe(outcome);
    });
  });
});

describe('useCancelOpenReplacement', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    forgetUnpaidReplacement('card-1');
  });

  /** The cached card would still point at a request canceled since. */
  it('reads the open request fresh, off the cache', async () => {
    mockReadOpen.mockResolvedValue(cardsWith(null));

    await cancelOpen();

    expect(mockReadOptions).toHaveBeenCalledWith({ fetchPolicy: 'no-cache' });
  });

  it("cancels the card's unpaid request so it can be asked for again", async () => {
    mockReadOpen.mockResolvedValue(cardsWith(unpaid));
    mockCancel.mockResolvedValue(canceled);

    expect(await cancelOpen()).toBe(CancelOpenReplacementOutcome.Cleared);
    expect(mockCancel).toHaveBeenCalledWith({
      variables: { input: { replacementId: 'r-1' } },
    });
  });

  it("forgets the request kept unpaid for the card once it's canceled", async () => {
    keepUnpaidReplacement('card-1', 'lost-home', 'r-1');
    mockReadOpen.mockResolvedValue(cardsWith(unpaid));
    mockCancel.mockResolvedValue(canceled);

    await cancelOpen();

    expect(readUnpaidReplacement('card-1', 'lost-home')).toBeUndefined();
  });

  /** A newer visit may have asked for the open request meanwhile. */
  it('cancels nothing once the visit that asked was left while the open request was read', async () => {
    let answerRead: (value: unknown) => void = () => undefined;
    mockReadOpen.mockReturnValueOnce(
      new Promise((resolve) => {
        answerRead = resolve;
      }),
    );
    let isCurrent = true;
    const { result } = renderHook(() => useCancelOpenReplacement());
    let outcome: CancelOpenReplacementOutcomeType | undefined;
    let pending: Promise<void> = Promise.resolve();
    await act(async () => {
      pending = result.current
        .cancelOpenReplacement('card-1', () => isCurrent)
        .then((answer) => {
          outcome = answer;
        });
    });

    isCurrent = false;
    await act(async () => {
      answerRead(cardsWith(unpaid));
      await pending;
    });

    expect(mockCancel).not.toHaveBeenCalled();
    expect(outcome).toBe(CancelOpenReplacementOutcome.Failed);
  });

  it('clears without a cancel when the card has no open request anymore', async () => {
    keepUnpaidReplacement('card-1', 'lost-home', 'r-1');
    mockReadOpen.mockResolvedValue(cardsWith(null));

    expect(await cancelOpen()).toBe(CancelOpenReplacementOutcome.Cleared);
    expect(mockCancel).not.toHaveBeenCalled();
    expect(readUnpaidReplacement('card-1', 'lost-home')).toBeUndefined();
  });

  /** A newer visit asked for B and kept it after its payment's answer was lost, while
   *  this cancel's answers were still on their way. */
  describe("with a newer visit's request kept meanwhile", () => {
    const held = () => {
      let answer: (value: unknown) => void = () => undefined;
      const promise = new Promise((resolve) => {
        answer = resolve;
      });
      return { promise, answer: (value: unknown) => answer(value) };
    };

    const cancelWhileBIsKept = async (
      read: ReturnType<typeof held>,
      cancel?: ReturnType<typeof held>,
    ) => {
      const { result } = renderHook(() => useCancelOpenReplacement());
      let pending: Promise<unknown> = Promise.resolve();
      await act(async () => {
        pending = result.current.cancelOpenReplacement('card-1', isStillCurrent);
      });
      keepUnpaidReplacement('card-1', 'stolen-office', 'r-2');
      return { pending, read, cancel };
    };

    it('keeps B when the cancel of A answers late', async () => {
      keepUnpaidReplacement('card-1', 'lost-home', 'r-1');
      const read = held();
      const cancel = held();
      mockReadOpen.mockReturnValueOnce(read.promise);
      mockCancel.mockReturnValueOnce(cancel.promise);
      const { pending } = await cancelWhileBIsKept(read, cancel);

      await act(async () => {
        read.answer(cardsWith(unpaid));
      });
      await act(async () => {
        cancel.answer(canceled);
        await pending;
      });

      expect(readUnpaidReplacement('card-1', 'stolen-office')).toBe('r-2');
    });

    it('keeps B when a read sent before it was kept finds no open request', async () => {
      keepUnpaidReplacement('card-1', 'lost-home', 'r-1');
      const read = held();
      mockReadOpen.mockReturnValueOnce(read.promise);
      const { pending } = await cancelWhileBIsKept(read);

      await act(async () => {
        read.answer(cardsWith(null));
        await pending;
      });

      expect(readUnpaidReplacement('card-1', 'stolen-office')).toBe('r-2');
    });

    it('keeps B when nothing was kept as the read went out', async () => {
      const read = held();
      mockReadOpen.mockReturnValueOnce(read.promise);
      const { pending } = await cancelWhileBIsKept(read);

      await act(async () => {
        read.answer(cardsWith(null));
        await pending;
      });

      expect(readUnpaidReplacement('card-1', 'stolen-office')).toBe('r-2');
    });
  });

  /** blink-card decides what can be canceled: PROCESSING covers a fee still being
   *  charged as well as one charged. */
  const pastRequested: [CardReplacementStatus, string, CancelOpenReplacementOutcomeType][] = [
    [
      CardReplacementStatus.Processing,
      'REPLACEMENT_IN_PROGRESS',
      CancelOpenReplacementOutcome.InProgress,
    ],
    [
      CardReplacementStatus.Processing,
      'OPERATION_NOT_PERMITTED',
      CancelOpenReplacementOutcome.Kept,
    ],
    [
      CardReplacementStatus.NewCardOrdered,
      'OPERATION_NOT_PERMITTED',
      CancelOpenReplacementOutcome.Kept,
    ],
  ];

  pastRequested.forEach(([status, code, outcome]) => {
    it(`asks blink-card to cancel an open request that is ${status}, refused with ${code}`, async () => {
      mockReadOpen.mockResolvedValue(cardsWith({ id: 'r-1', status }));
      mockCancel.mockResolvedValue({ errors: [refusal(code)] });

      expect(await cancelOpen()).toBe(outcome);
      expect(mockCancel).toHaveBeenCalledWith({
        variables: { input: { replacementId: 'r-1' } },
      });
    });
  });

  const refusals: [string, CancelOpenReplacementOutcomeType][] = [
    ['REPLACEMENT_IN_PROGRESS', CancelOpenReplacementOutcome.InProgress],
    ['OPERATION_NOT_PERMITTED', CancelOpenReplacementOutcome.Kept],
    ['REPLACEMENT_NOT_FOUND', CancelOpenReplacementOutcome.Failed],
  ];

  refusals.forEach(([code, outcome]) => {
    it(`reads a cancel refused with ${code} in the answer's errors`, async () => {
      keepUnpaidReplacement('card-1', 'lost-home', 'r-1');
      mockReadOpen.mockResolvedValue(cardsWith(unpaid));
      mockCancel.mockResolvedValue({ errors: [refusal(code)] });

      expect(await cancelOpen()).toBe(outcome);
      expect(readUnpaidReplacement('card-1', 'lost-home')).toBe('r-1');
    });

    it(`reads a cancel refused with ${code} thrown`, async () => {
      mockReadOpen.mockResolvedValue(cardsWith(unpaid));
      mockCancel.mockRejectedValue(new ApolloError({ graphQLErrors: [refusal(code)] }));

      expect(await cancelOpen()).toBe(outcome);
    });
  });

  it('fails when the cancel answers no request', async () => {
    mockReadOpen.mockResolvedValue(cardsWith(unpaid));
    mockCancel.mockResolvedValue({ data: null });

    expect(await cancelOpen()).toBe(CancelOpenReplacementOutcome.Failed);
  });

  it('fails when the cancel answers another status', async () => {
    mockReadOpen.mockResolvedValue(cardsWith(unpaid));
    mockCancel.mockResolvedValue({
      data: {
        cardReplacementCancel: { id: 'r-1', status: CardReplacementStatus.Requested },
      },
    });

    expect(await cancelOpen()).toBe(CancelOpenReplacementOutcome.Failed);
  });

  /** A cancel that landed lets the next try ask again; one that didn't is sent again,
   *  and canceling one already canceled returns it as it is. */
  it("fails, keeping the kept request, when the cancel's answer is lost", async () => {
    keepUnpaidReplacement('card-1', 'lost-home', 'r-1');
    mockReadOpen.mockResolvedValue(cardsWith(unpaid));
    mockCancel.mockRejectedValue(
      new ApolloError({ networkError: new Error('Network request failed') }),
    );

    expect(await cancelOpen()).toBe(CancelOpenReplacementOutcome.Failed);
    expect(readUnpaidReplacement('card-1', 'lost-home')).toBe('r-1');
  });

  it("fails without a cancel when the open request can't be read", async () => {
    mockReadOpen.mockResolvedValue({ data: undefined, error: new Error('offline') });

    expect(await cancelOpen()).toBe(CancelOpenReplacementOutcome.Failed);
    expect(mockCancel).not.toHaveBeenCalled();
  });

  it('fails without a cancel when the read throws', async () => {
    mockReadOpen.mockRejectedValue(new Error('offline'));

    expect(await cancelOpen()).toBe(CancelOpenReplacementOutcome.Failed);
    expect(mockCancel).not.toHaveBeenCalled();
  });

  it("fails without a cancel when the card isn't in the answer", async () => {
    mockReadOpen.mockResolvedValue({
      data: { me: { id: 'user-1', defaultAccount: { id: 'account-1', cards: [] } } },
    });

    expect(await cancelOpen()).toBe(CancelOpenReplacementOutcome.Failed);
    expect(mockCancel).not.toHaveBeenCalled();
  });
});
