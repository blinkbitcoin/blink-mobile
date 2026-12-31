import { ApolloError } from '@apollo/client';
import {
  CardCollateralBalanceDocument,
  CardDocument,
  CardReplacementStatus,
} from '@app/graphql/generated';
import {
  forgetUnpaidReplacement,
  keepUnpaidReplacement,
  outcomeOfErrorCode,
  outcomeOfStatus,
  PayReplacementOutcome,
  type PayReplacementOutcomeType,
  readUnpaidReplacement,
  usePayReplacement,
} from '@app/screens/card-screen/replace-card-screens/hooks/use-pay-replacement';
import { it } from '@jest/globals';
import { act, renderHook } from '@testing-library/react-native';
import { GraphQLError } from 'graphql';

const mockDispatch = jest.fn();
jest.mock('@app/graphql/generated', () => ({
  ...jest.requireActual('@app/graphql/generated'),
  useCardReplacementDispatchMutation: () => [mockDispatch, { loading: false }],
}));

jest.mock('@app/utils/toast', () => ({
  toastShow: jest.fn(),
}));

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({
    LL: {
      CardFlow: {
        ReplaceCard: {
          errors: {
            paymentUnavailable: () => "Can't be paid right now.",
            paymentInProgress: () => 'Already going through.',
            paymentCardBlocked: () => "This card account can't pay.",
            paymentFailed: () => "Couldn't be paid.",
            paymentUnconfirmed: () => "Couldn't confirm your payment.",
            paymentRefunded: () => 'The fee went back.',
          },
        },
      },
    },
  }),
}));

import { toastShow } from '@app/utils/toast';

const refusal = (code: string) =>
  new GraphQLError('refused', {
    extensions: { code },
  });

const answering = (status: CardReplacementStatus) => ({
  data: { cardReplacementDispatch: { id: 'r-1', status } },
});

const pay = async () => {
  const { result } = renderHook(() => usePayReplacement());
  let outcome: PayReplacementOutcomeType | undefined;
  await act(async () => {
    outcome = await result.current.payReplacement('r-1');
  });
  return outcome;
};

const toastMessage = () => (toastShow as jest.Mock).mock.calls.map(([{ message }]) => message);

describe('outcomeOfStatus', () => {
  const cases: [CardReplacementStatus, PayReplacementOutcomeType][] = [
    [CardReplacementStatus.Completed, PayReplacementOutcome.Paid],
    [CardReplacementStatus.NewCardOrdered, PayReplacementOutcome.Paid],
    [CardReplacementStatus.Processing, PayReplacementOutcome.Paid],
    [CardReplacementStatus.Refunded, PayReplacementOutcome.Refunded],
    [CardReplacementStatus.Canceled, PayReplacementOutcome.NotFound],
    [CardReplacementStatus.Requested, PayReplacementOutcome.NotPaid],
  ];

  cases.forEach(([status, outcome]) => {
    it(`reads ${status} as ${outcome}`, () => {
      expect(outcomeOfStatus(status)).toBe(outcome);
    });
  });
});

describe('outcomeOfErrorCode', () => {
  const cases: [unknown, PayReplacementOutcomeType][] = [
    ['INSUFFICIENT_CARD_BALANCE', PayReplacementOutcome.ShortOfBalance],
    ['REPLACEMENT_NOT_FOUND', PayReplacementOutcome.NotFound],
    ['SERVICE_UNAVAILABLE', PayReplacementOutcome.NotPaid],
    ['REPLACEMENT_IN_PROGRESS', PayReplacementOutcome.NotPaid],
    ['CARD_BLOCKED', PayReplacementOutcome.NotPaid],
    ['REPLACEMENT_FAILED', PayReplacementOutcome.NotPaid],
    ['OPERATION_NOT_PERMITTED', PayReplacementOutcome.NotPaid],
    [undefined, PayReplacementOutcome.NotPaid],
  ];

  cases.forEach(([code, outcome]) => {
    it(`reads ${String(code)} as ${outcome}`, () => {
      expect(outcomeOfErrorCode(code)).toBe(outcome);
    });
  });
});

describe('the request kept unpaid', () => {
  beforeEach(() => forgetUnpaidReplacement('card-1'));

  it('is read back for the same choices', () => {
    keepUnpaidReplacement('card-1', 'lost-home', 'r-1');

    expect(readUnpaidReplacement('card-1', 'lost-home')).toBe('r-1');
  });

  it("isn't for other choices, which are asked for anew", () => {
    keepUnpaidReplacement('card-1', 'lost-home', 'r-1');

    expect(readUnpaidReplacement('card-1', 'lost-office')).toBeUndefined();
  });

  it('is kept per card', () => {
    keepUnpaidReplacement('card-1', 'lost-home', 'r-1');

    expect(readUnpaidReplacement('card-2', 'lost-home')).toBeUndefined();
  });

  it('is gone once forgotten', () => {
    keepUnpaidReplacement('card-1', 'lost-home', 'r-1');
    forgetUnpaidReplacement('card-1');

    expect(readUnpaidReplacement('card-1', 'lost-home')).toBeUndefined();
  });

  it('is gone once forgotten by its own id', () => {
    keepUnpaidReplacement('card-1', 'lost-home', 'r-1');
    forgetUnpaidReplacement('card-1', 'r-1');

    expect(readUnpaidReplacement('card-1', 'lost-home')).toBeUndefined();
  });

  /** An older payment that ends after a newer attempt kept its own request. */
  it("stays when another request's id is forgotten", () => {
    keepUnpaidReplacement('card-1', 'lost-office', 'r-2');
    forgetUnpaidReplacement('card-1', 'r-1');

    expect(readUnpaidReplacement('card-1', 'lost-office')).toBe('r-2');
  });
});

describe('usePayReplacement', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("pays the kept request it's given", async () => {
    mockDispatch.mockResolvedValue(answering(CardReplacementStatus.Completed));

    await pay();

    expect(mockDispatch).toHaveBeenCalledWith(
      expect.objectContaining({ variables: { input: { replacementId: 'r-1' } } }),
    );
  });

  /** Apollo reads them again once the answer lands, even when the screen is gone. */
  it('reads the cards and the Card Balance again with the answer', async () => {
    mockDispatch.mockResolvedValue(answering(CardReplacementStatus.Completed));

    await pay();

    expect(mockDispatch).toHaveBeenCalledWith(
      expect.objectContaining({
        refetchQueries: [CardDocument, CardCollateralBalanceDocument],
      }),
    );
  });

  it('is paid, without a message, once the new card is ordered', async () => {
    mockDispatch.mockResolvedValue(answering(CardReplacementStatus.NewCardOrdered));

    expect(await pay()).toBe(PayReplacementOutcome.Paid);
    expect(toastShow).not.toHaveBeenCalled();
  });

  it('says the fee went back when Rain refused the new card', async () => {
    mockDispatch.mockResolvedValue(answering(CardReplacementStatus.Refunded));

    expect(await pay()).toBe(PayReplacementOutcome.Refunded);
    expect(toastMessage()).toEqual(['The fee went back.']);
  });

  it("says it couldn't be paid when the request is still waiting", async () => {
    mockDispatch.mockResolvedValue(answering(CardReplacementStatus.Requested));

    expect(await pay()).toBe(PayReplacementOutcome.NotPaid);
    expect(toastMessage()).toEqual(["Couldn't be paid."]);
  });

  /** Canceled on another device: blink-card does nothing for it, and the next try asks
   *  for a new one. */
  it("says it couldn't be paid when the request was canceled", async () => {
    mockDispatch.mockResolvedValue(answering(CardReplacementStatus.Canceled));

    expect(await pay()).toBe(PayReplacementOutcome.NotFound);
    expect(toastMessage()).toEqual(["Couldn't be paid."]);
  });

  it("says it couldn't be paid when the answer has no replacement", async () => {
    mockDispatch.mockResolvedValue({ data: null });

    expect(await pay()).toBe(PayReplacementOutcome.NotPaid);
    expect(toastMessage()).toEqual(["Couldn't be paid."]);
  });

  /** The confirm step shows the short balance itself, with a way to add funds. */
  it('leaves a short Card Balance to the step, without a toast', async () => {
    mockDispatch.mockResolvedValue({ errors: [refusal('INSUFFICIENT_CARD_BALANCE')] });

    expect(await pay()).toBe(PayReplacementOutcome.ShortOfBalance);
    expect(toastShow).not.toHaveBeenCalled();
  });

  const refusals: [string, PayReplacementOutcomeType, string][] = [
    ['SERVICE_UNAVAILABLE', PayReplacementOutcome.NotPaid, "Can't be paid right now."],
    ['REPLACEMENT_IN_PROGRESS', PayReplacementOutcome.NotPaid, 'Already going through.'],
    ['CARD_BLOCKED', PayReplacementOutcome.NotPaid, "This card account can't pay."],
    ['REPLACEMENT_FAILED', PayReplacementOutcome.NotPaid, "Couldn't be paid."],
    ['REPLACEMENT_NOT_FOUND', PayReplacementOutcome.NotFound, "Couldn't be paid."],
  ];

  refusals.forEach(([code, outcome, message]) => {
    it(`says why for ${code} in the answer's errors`, async () => {
      mockDispatch.mockResolvedValue({ errors: [refusal(code)] });

      expect(await pay()).toBe(outcome);
      expect(toastMessage()).toEqual([message]);
    });

    it(`says why for ${code} thrown`, async () => {
      mockDispatch.mockRejectedValue(new ApolloError({ graphQLErrors: [refusal(code)] }));

      expect(await pay()).toBe(outcome);
      expect(toastMessage()).toEqual([message]);
    });
  });

  it("leaves a short Card Balance to the step when it's thrown too", async () => {
    mockDispatch.mockRejectedValue(
      new ApolloError({ graphQLErrors: [refusal('INSUFFICIENT_CARD_BALANCE')] }),
    );

    expect(await pay()).toBe(PayReplacementOutcome.ShortOfBalance);
    expect(toastShow).not.toHaveBeenCalled();
  });

  /** A lost answer may hide a payment that landed: paying again never charges twice. */
  it("says the payment isn't confirmed when the answer is lost", async () => {
    mockDispatch.mockRejectedValue(
      new ApolloError({ networkError: new Error('Network request failed') }),
    );

    expect(await pay()).toBe(PayReplacementOutcome.NotPaid);
    expect(toastMessage()).toEqual(["Couldn't confirm your payment."]);
  });
});
