import type { ShippingAddressInput } from '@app/graphql/generated';
import { loadLocale } from '@app/i18n/i18n-util.sync';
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

  it('tells the member a replacement is already requested, in their language', async () => {
    mockMutate.mockResolvedValue({ data: null, error: alreadyRequested() });

    const outcome = await replace();

    expect(outcome?.outcome).toBe(ReplaceCardOutcome.AlreadyRequested);
    expect(toastShow).toHaveBeenCalledTimes(1);
    expect(toastShow).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'You already asked to replace this card.' }),
    );
  });

  it('reads an already requested refusal that arrives as a thrown error', async () => {
    mockMutate.mockRejectedValue(alreadyRequested());

    const outcome = await replace();

    expect(outcome?.outcome).toBe(ReplaceCardOutcome.AlreadyRequested);
    expect(toastShow).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'You already asked to replace this card.' }),
    );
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
