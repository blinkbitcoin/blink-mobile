import { loadLocale } from '@app/i18n/i18n-util.sync';
import { fireEvent, render } from '@testing-library/react-native';
import type React from 'react';

import { ContextForScreen } from '../../../__tests__/screens/helper';
import { CardMoveConfirmationModal } from './card-move-confirmation-modal';

type ModalProps = {
  isVisible: boolean;
  title: string;
  body: React.ReactNode;
  primaryButtonTitle: string;
  primaryButtonOnPress: () => void;
  secondaryButtonTitle: string;
  secondaryButtonOnPress: () => void;
};

/** The modal's content and buttons, without its animation. */
jest.mock('@app/components/custom-modal/custom-modal', () => {
  const { Pressable, Text, View } = jest.requireActual('react-native');
  return {
    __esModule: true,
    default: (props: ModalProps) =>
      props.isVisible ? (
        <View>
          <Text>{props.title}</Text>
          {props.body}
          <Pressable accessibilityRole="button" onPress={props.primaryButtonOnPress}>
            <Text>{props.primaryButtonTitle}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={props.secondaryButtonOnPress}>
            <Text>{props.secondaryButtonTitle}</Text>
          </Pressable>
        </View>
      ) : null,
  };
});

jest.mock('@app/hooks/use-display-currency', () => ({
  useDisplayCurrency: () => ({
    formatMoneyAmount: ({ moneyAmount }: { moneyAmount: { amount: number } }) =>
      `${moneyAmount.amount} SAT`,
  }),
}));

const onConfirm = jest.fn();
const onRetryEarlier = jest.fn();
const onDismiss = jest.fn();

const renderModal = (props: Partial<React.ComponentProps<typeof CardMoveConfirmationModal>>) =>
  render(
    <ContextForScreen>
      <CardMoveConfirmationModal onConfirm={onConfirm} onDismiss={onDismiss} {...props} />
    </ContextForScreen>,
  );

describe('CardMoveConfirmationModal', () => {
  beforeEach(() => {
    loadLocale('en');
    jest.clearAllMocks();
  });

  it('asks nothing while no move is held', async () => {
    const { queryByText } = await renderModal({});

    expect(queryByText('Send this transfer anyway?')).toBeNull();
    expect(queryByText('Send your last transfer again?')).toBeNull();
  });

  it('asks about a top-up support is looking at, with its amount', async () => {
    const { getByText, getByRole } = await renderModal({
      confirmation: { pendingAmountSats: 5000 },
    });

    expect(getByText('Send this transfer anyway?')).toBeTruthy();
    expect(getByText(/Your last top-up of 5000 SAT is under review with support/)).toBeTruthy();
    await fireEvent.press(getByRole('button', { name: 'Send anyway' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("says the last move can't be checked when its amount isn't known, and cancels", async () => {
    const { getByText, getByRole } = await renderModal({ confirmation: {} });

    expect(getByText(/We couldn't check your last transfer/)).toBeTruthy();
    await fireEvent.press(getByRole('button', { name: 'Cancel' }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('offers to send an unanswered withdrawal again, or this one in its place', async () => {
    const { getByText, getByRole } = await renderModal({
      confirmation: { earlierAmountSats: 1000 },
      onRetryEarlier,
    });

    expect(getByText('Send your last transfer again?')).toBeTruthy();
    expect(getByText(/your last transfer of 1000 SAT/)).toBeTruthy();
    await fireEvent.press(getByRole('button', { name: 'Try the last one again' }));
    expect(onRetryEarlier).toHaveBeenCalledTimes(1);
    await fireEvent.press(getByRole('button', { name: 'Send this one instead' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('asks the usual question for an earlier amount it has no way to retry', async () => {
    const { getByText, queryByText } = await renderModal({
      confirmation: { earlierAmountSats: 1000 },
    });

    expect(getByText('Send this transfer anyway?')).toBeTruthy();
    expect(queryByText('Try the last one again')).toBeNull();
  });
});
