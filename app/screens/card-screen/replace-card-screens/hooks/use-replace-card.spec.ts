import type { ShippingAddressInput } from '@app/graphql/generated';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import { CancelOpenReplacementOutcome } from '@app/screens/card-screen/replace-card-screens/hooks/use-cancel-open-replacement';
import {
  ReplaceCardOutcome,
  type ReplaceCardResult,
  useReplaceCard,
} from '@app/screens/card-screen/replace-card-screens/hooks/use-replace-card';
import { Issue, type IssueType } from '@app/screens/card-screen/replace-card-screens/steps/types';
import { it } from '@jest/globals';
import { act, renderHook } from '@testing-library/react-native';

const mockMutate = jest.fn();
jest.mock('@app/graphql/generated', () => ({
  ...jest.requireActual('@app/graphql/generated'),
  useCardReplaceMutation: () => [mockMutate, { loading: false }],
}));

const mockCancelOpen = jest.fn();
jest.mock(
  '@app/screens/card-screen/replace-card-screens/hooks/use-cancel-open-replacement',
  () => ({
    ...jest.requireActual(
      '@app/screens/card-screen/replace-card-screens/hooks/use-cancel-open-replacement',
    ),
    useCancelOpenReplacement: () => ({
      cancelOpenReplacement: mockCancelOpen,
      loading: false,
    }),
  }),
);

jest.mock('@app/graphql/utils', () => ({
  getErrorMessages: (
    input: readonly { message: string }[] | { errors: readonly { message: string }[] },
  ) => ('errors' in input ? input.errors : input).map((e) => e.message).join(', '),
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
            replaceFailed: () => 'Failed to replace card. Please try again.',
            alreadyRequested: () => 'You already asked to replace this card.',
            paymentInProgress: () => 'Still going through.',
          },
        },
      },
    },
  }),
}));

import { toastShow } from '@app/utils/toast';
import { graphQLErrors } from '../../../../../__tests__/helpers/apollo-errors';

const shippingAddress: ShippingAddressInput = {
  line1: '123 Main Street',
  line2: '',
  city: 'New York',
  region: 'NY',
  postalCode: '10001',
  countryCode: 'US',
  phoneNumber: '+15555550100',
};

const alreadyRequested = () =>
  graphQLErrors({
    message: 'A replacement is already requested',
    extensions: { code: 'REPLACEMENT_ALREADY_REQUESTED' },
  });

const replace = async (issue: IssueType = Issue.Lost) => {
  const { result } = await renderHook(() => useReplaceCard());
  let outcome: ReplaceCardResult | undefined;
  await act(async () => {
    outcome = await result.current.replaceCard({
      cardId: 'card-123',
      issue,
      shippingAddress,
    });
  });
  return outcome;
};

describe('useReplaceCard', () => {
  beforeEach(() => {
    loadLocale('en');
    jest.clearAllMocks();
  });

  it.each([
    [Issue.Lost, 'LOST'],
    [Issue.Stolen, 'STOLEN'],
    [Issue.Damaged, 'DAMAGED'],
  ])("sends a %s card's request with its reason, address and courier", async (issue, reason) => {
    mockMutate.mockResolvedValue({ data: { cardReplace: { id: 'r-1' } }, error: undefined });

    const outcome = await replace(issue);

    expect(outcome).toEqual({
      outcome: ReplaceCardOutcome.Requested,
      replacementId: 'r-1',
    });
    expect(mockMutate).toHaveBeenCalledWith({
      variables: {
        input: {
          cardId: 'card-123',
          reason,
          shippingAddress,
          deliveryOption: 'COURIER',
        },
      },
    });
    expect(toastShow).not.toHaveBeenCalled();
  });

  it("sends a virtual card's request without an address or a delivery", async () => {
    mockMutate.mockResolvedValue({ data: { cardReplace: { id: 'r-1' } }, error: undefined });
    const { result } = await renderHook(() => useReplaceCard());

    let outcome: ReplaceCardResult | undefined;
    await act(async () => {
      outcome = await result.current.replaceCard({
        cardId: 'card-123',
        issue: Issue.Lost,
      });
    });

    expect(outcome).toEqual({
      outcome: ReplaceCardOutcome.Requested,
      replacementId: 'r-1',
    });
    expect(mockMutate).toHaveBeenCalledWith({
      variables: { input: { cardId: 'card-123', reason: 'LOST' } },
    });
  });

  it('leaves the outcome unknown when the answer carries a network error', async () => {
    mockMutate.mockResolvedValue({ data: null, error: new Error('Network error') });

    const outcome = await replace();

    expect(outcome?.outcome).toBe(ReplaceCardOutcome.Unknown);
  });

  it("shows the server's message when the request is refused", async () => {
    mockMutate.mockResolvedValue({ data: null, error: graphQLErrors('Some error') });

    const outcome = await replace();

    expect(outcome?.outcome).toBe(ReplaceCardOutcome.Failed);
    expect(toastShow).toHaveBeenCalledWith(expect.objectContaining({ message: 'Some error' }));
  });

  describe('a card with a request already open', () => {
    const refusedAsRequested = { data: null, error: alreadyRequested() };
    const requestedAgain = { data: { cardReplace: { id: 'r-2' } }, error: undefined };

    it('cancels the one left unpaid and asks again with the new choices', async () => {
      mockMutate.mockResolvedValueOnce(refusedAsRequested).mockResolvedValueOnce(requestedAgain);
      mockCancelOpen.mockResolvedValue(CancelOpenReplacementOutcome.Cleared);

      const outcome = await replace();

      expect(outcome).toEqual({
        outcome: ReplaceCardOutcome.Requested,
        replacementId: 'r-2',
      });
      expect(mockCancelOpen).toHaveBeenCalledWith('card-123', expect.any(Function));
      expect(mockMutate).toHaveBeenCalledTimes(2);
      expect(toastShow).not.toHaveBeenCalled();
    });

    it('reads the refusal when it arrives as a thrown error', async () => {
      mockMutate.mockRejectedValueOnce(alreadyRequested()).mockResolvedValueOnce(requestedAgain);
      mockCancelOpen.mockResolvedValue(CancelOpenReplacementOutcome.Cleared);

      const outcome = await replace();

      expect(outcome?.outcome).toBe(ReplaceCardOutcome.Requested);
      expect(mockCancelOpen).toHaveBeenCalledTimes(1);
    });

    it('tells the member, in their language, when the open one is paid', async () => {
      mockMutate.mockResolvedValue(refusedAsRequested);
      mockCancelOpen.mockResolvedValue(CancelOpenReplacementOutcome.Kept);

      const outcome = await replace();

      expect(outcome?.outcome).toBe(ReplaceCardOutcome.AlreadyRequested);
      expect(mockMutate).toHaveBeenCalledTimes(1);
      expect(toastShow).toHaveBeenCalledTimes(1);
      expect(toastShow).toHaveBeenCalledWith(
        expect.objectContaining({ message: 'You already asked to replace this card.' }),
      );
    });

    it("says the open one is still going through while it's being paid", async () => {
      mockMutate.mockResolvedValue(refusedAsRequested);
      mockCancelOpen.mockResolvedValue(CancelOpenReplacementOutcome.InProgress);

      const outcome = await replace();

      expect(outcome?.outcome).toBe(ReplaceCardOutcome.AlreadyRequested);
      expect(mockMutate).toHaveBeenCalledTimes(1);
      expect(toastShow).toHaveBeenCalledWith(
        expect.objectContaining({ message: 'Still going through.' }),
      );
    });

    /** The open one may still stand. */
    it("leaves the outcome unknown when the open one can't be read or canceled", async () => {
      mockMutate.mockResolvedValue(refusedAsRequested);
      mockCancelOpen.mockResolvedValue(CancelOpenReplacementOutcome.Failed);

      const outcome = await replace();

      expect(outcome?.outcome).toBe(ReplaceCardOutcome.Unknown);
      expect(mockMutate).toHaveBeenCalledTimes(1);
      expect(toastShow).toHaveBeenCalledWith(
        expect.objectContaining({ message: 'Failed to replace card. Please try again.' }),
      );
    });

    /** Another device may open a request between the cancel and the new one. */
    it('asks only once more, and keeps a request opened again meanwhile', async () => {
      mockMutate.mockResolvedValue(refusedAsRequested);
      mockCancelOpen.mockResolvedValue(CancelOpenReplacementOutcome.Cleared);

      const outcome = await replace();

      expect(outcome?.outcome).toBe(ReplaceCardOutcome.AlreadyRequested);
      expect(mockMutate).toHaveBeenCalledTimes(2);
      expect(mockCancelOpen).toHaveBeenCalledTimes(1);
      expect(toastShow).toHaveBeenCalledWith(
        expect.objectContaining({ message: 'You already asked to replace this card.' }),
      );
    });

    it("sends a virtual card's request again without an address after the cancel", async () => {
      mockMutate.mockResolvedValueOnce(refusedAsRequested).mockResolvedValueOnce(requestedAgain);
      mockCancelOpen.mockResolvedValue(CancelOpenReplacementOutcome.Cleared);
      const { result } = await renderHook(() => useReplaceCard());

      let outcome: ReplaceCardResult | undefined;
      await act(async () => {
        outcome = await result.current.replaceCard({
          cardId: 'card-123',
          issue: Issue.Lost,
        });
      });

      expect(outcome?.outcome).toBe(ReplaceCardOutcome.Requested);
      expect(mockMutate).toHaveBeenLastCalledWith({
        variables: { input: { cardId: 'card-123', reason: 'LOST' } },
      });
    });

    it("shows the server's message when the new request is refused", async () => {
      mockMutate
        .mockResolvedValueOnce(refusedAsRequested)
        .mockResolvedValueOnce({ data: null, error: graphQLErrors('Invalid address') });
      mockCancelOpen.mockResolvedValue(CancelOpenReplacementOutcome.Cleared);

      const outcome = await replace();

      expect(outcome?.outcome).toBe(ReplaceCardOutcome.Failed);
      expect(toastShow).toHaveBeenCalledWith(
        expect.objectContaining({ message: 'Invalid address' }),
      );
    });

    /** The open request may be one a newer visit asked for. */
    it('cancels nothing once the screen is gone', async () => {
      let refuse: (answer: unknown) => void = () => {};
      mockMutate.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            refuse = resolve;
          }),
      );
      const { result, unmount } = await renderHook(() => useReplaceCard());

      let outcome: ReplaceCardResult | undefined;
      const replacing = result.current
        .replaceCard({ cardId: 'card-123', issue: Issue.Lost, shippingAddress })
        .then((answer) => {
          outcome = answer;
        });
      await unmount();
      await act(async () => {
        refuse(refusedAsRequested);
        await replacing;
      });

      expect(outcome?.outcome).toBe(ReplaceCardOutcome.AlreadyRequested);
      expect(mockCancelOpen).not.toHaveBeenCalled();
      expect(toastShow).not.toHaveBeenCalled();
    });

    it('asks for nothing more when the screen is gone after the cancel', async () => {
      mockMutate.mockResolvedValue(refusedAsRequested);
      let clear: (outcome: string) => void = () => {};
      mockCancelOpen.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            clear = resolve;
          }),
      );
      const { result, unmount } = await renderHook(() => useReplaceCard());

      let outcome: ReplaceCardResult | undefined;
      let replacing: Promise<void> = Promise.resolve();
      await act(async () => {
        replacing = result.current
          .replaceCard({ cardId: 'card-123', issue: Issue.Lost, shippingAddress })
          .then((answer) => {
            outcome = answer;
          });
      });
      await unmount();
      await act(async () => {
        clear(CancelOpenReplacementOutcome.Cleared);
        await replacing;
      });

      expect(outcome?.outcome).toBe(ReplaceCardOutcome.AlreadyRequested);
      expect(mockMutate).toHaveBeenCalledTimes(1);
      expect(toastShow).not.toHaveBeenCalled();
    });

    /** The member went back to the delivery step while the request was asked for: the
     *  screen stays mounted, and that visit is over. */
    it('cancels nothing once the confirmation that asked was left', async () => {
      let refuse: (answer: unknown) => void = () => {};
      mockMutate.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            refuse = resolve;
          }),
      );
      let isVisitCurrent = true;
      const { result } = await renderHook(() => useReplaceCard());

      let outcome: ReplaceCardResult | undefined;
      let replacing: Promise<void> = Promise.resolve();
      await act(async () => {
        replacing = result.current
          .replaceCard(
            { cardId: 'card-123', issue: Issue.Lost, shippingAddress },
            () => isVisitCurrent,
          )
          .then((answer) => {
            outcome = answer;
          });
      });
      isVisitCurrent = false;
      await act(async () => {
        refuse(refusedAsRequested);
        await replacing;
      });

      expect(outcome?.outcome).toBe(ReplaceCardOutcome.AlreadyRequested);
      expect(mockCancelOpen).not.toHaveBeenCalled();
    });

    it("hands the cancel the confirmation's visit, and asks for nothing more once it was left", async () => {
      mockMutate.mockResolvedValue(refusedAsRequested);
      let clear: (outcome: string) => void = () => {};
      let cancelIsCurrent: () => boolean = () => true;
      mockCancelOpen.mockImplementationOnce(
        (_cardId: string, isCurrent: () => boolean) =>
          new Promise((resolve) => {
            cancelIsCurrent = isCurrent;
            clear = resolve;
          }),
      );
      let isVisitCurrent = true;
      const { result } = await renderHook(() => useReplaceCard());

      let outcome: ReplaceCardResult | undefined;
      let replacing: Promise<void> = Promise.resolve();
      await act(async () => {
        replacing = result.current
          .replaceCard(
            { cardId: 'card-123', issue: Issue.Lost, shippingAddress },
            () => isVisitCurrent,
          )
          .then((answer) => {
            outcome = answer;
          });
      });
      expect(cancelIsCurrent()).toBe(true);
      isVisitCurrent = false;
      expect(cancelIsCurrent()).toBe(false);
      await act(async () => {
        clear(CancelOpenReplacementOutcome.Cleared);
        await replacing;
      });

      expect(outcome?.outcome).toBe(ReplaceCardOutcome.AlreadyRequested);
      expect(mockMutate).toHaveBeenCalledTimes(1);
      expect(toastShow).not.toHaveBeenCalled();
    });

    it('shows why the new request failed after the cancel', async () => {
      mockMutate
        .mockResolvedValueOnce(refusedAsRequested)
        .mockRejectedValueOnce(new Error('Network error'));
      mockCancelOpen.mockResolvedValue(CancelOpenReplacementOutcome.Cleared);

      const outcome = await replace();

      expect(outcome?.outcome).toBe(ReplaceCardOutcome.Unknown);
      expect(toastShow).toHaveBeenCalledWith(expect.objectContaining({ message: 'Network error' }));
    });
  });

  it('shows the thrown message for any other thrown refusal', async () => {
    mockMutate.mockRejectedValue(graphQLErrors('Invalid address'));

    const outcome = await replace();

    expect(outcome?.outcome).toBe(ReplaceCardOutcome.Failed);
    expect(toastShow).toHaveBeenCalledWith(expect.objectContaining({ message: 'Invalid address' }));
  });

  it('leaves the outcome unknown, with the generic message, when the answer has no request', async () => {
    mockMutate.mockResolvedValue({ data: { cardReplace: null }, error: undefined });

    const outcome = await replace();

    expect(outcome?.outcome).toBe(ReplaceCardOutcome.Unknown);
    expect(toastShow).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'Failed to replace card. Please try again.' }),
    );
  });

  /** The request may have reached blink-card before the network lost its answer. */
  it("leaves the outcome unknown, with a network error's message", async () => {
    mockMutate.mockRejectedValue(new Error('Network error'));

    const outcome = await replace();

    expect(outcome?.outcome).toBe(ReplaceCardOutcome.Unknown);
    expect(toastShow).toHaveBeenCalledWith(expect.objectContaining({ message: 'Network error' }));
  });

  it('leaves the outcome unknown, quietly, on a throw that is not an error', async () => {
    mockMutate.mockRejectedValue('boom');

    const outcome = await replace();

    expect(outcome?.outcome).toBe(ReplaceCardOutcome.Unknown);
    expect(toastShow).not.toHaveBeenCalled();
  });
});
