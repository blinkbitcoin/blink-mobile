import { loadLocale } from '@app/i18n/i18n-util.sync';
import { ConfirmDestinationModal } from '@app/screens/send-bitcoin-screen/confirm-destination-modal';
import {
  DestinationState,
  SendBitcoinActions,
  type SendBitcoinDestinationState,
} from '@app/screens/send-bitcoin-screen/send-bitcoin-reducer';
import { fireEvent, render, screen } from '@testing-library/react-native';

import { flushEffects } from '../../../__tests__/helpers/flush-effects';
import { ContextForScreen } from '../../../__tests__/screens/helper';

jest.mock('react-native-modal', () => jest.requireActual('@mocks/react-native-modal-mock'));

jest.mock('@app/hooks', () => ({
  ...jest.requireActual('@app/hooks'),
  useAppConfig: () => ({
    appConfig: {
      galoyInstance: { lnAddressHostname: 'blink.sv', name: 'Blink' },
    },
  }),
}));

const confirmationState: SendBitcoinDestinationState = {
  unparsedDestination: 'alice',
  destinationState: DestinationState.RequiresUsernameConfirmation,
  confirmationUsernameType: { type: 'new-username', username: 'alice' },
};

const CHECKBOX_LABEL = 'alice@blink.sv is the right address.';
const CONFIRM = "I'm 100% sure";

const renderModal = async (
  destinationState: SendBitcoinDestinationState = confirmationState,
  dispatch = jest.fn(),
) => {
  await render(
    <ContextForScreen>
      <ConfirmDestinationModal
        destinationState={destinationState}
        dispatchDestinationStateAction={dispatch}
      />
    </ContextForScreen>,
  );
  await flushEffects();
  return dispatch;
};

describe('ConfirmDestinationModal', () => {
  beforeAll(() => {
    loadLocale('en');
  });

  it('renders nothing when the destination does not need username confirmation', async () => {
    await renderModal({ ...confirmationState, destinationState: DestinationState.Valid });

    expect(screen.queryByTestId('modal')).toBeNull();
    expect(screen.queryByText("You've never sent money to this address")).toBeNull();
  });

  it('shows the title, the bank warning and the lightning address to confirm', async () => {
    await renderModal();

    expect(screen.getByTestId('modal')).toBeTruthy();
    expect(screen.getByText("You've never sent money to this address")).toBeTruthy();
    expect(
      screen.getByText(
        "If the Blink address is entered incorrectly, Blink can't undo the transaction.",
      ),
    ).toBeTruthy();
    expect(screen.getByTestId('address-is-right').props.children).toBe(CHECKBOX_LABEL);
    expect(screen.getByText(CONFIRM)).toBeTruthy();
    expect(screen.getByText('Back')).toBeTruthy();
  });

  it('does not confirm until the address checkbox is ticked', async () => {
    const dispatch = await renderModal();

    await fireEvent.press(screen.getByText(CONFIRM));

    expect(dispatch).not.toHaveBeenCalled();
  });

  it('confirms the unparsed destination once the checkbox is ticked', async () => {
    const dispatch = await renderModal();

    await fireEvent.press(screen.getByLabelText(CHECKBOX_LABEL));
    await fireEvent.press(screen.getByText(CONFIRM));

    expect(dispatch).toHaveBeenCalledTimes(1);
    expect(dispatch).toHaveBeenCalledWith({
      type: SendBitcoinActions.SetConfirmed,
      payload: { unparsedDestination: 'alice' },
    });
  });

  it('toggles the confirmation from the row and unticks it on a second press', async () => {
    const dispatch = await renderModal();

    await fireEvent.press(screen.getByTestId('address-is-right'));
    await fireEvent.press(screen.getByTestId('address-is-right'));
    await fireEvent.press(screen.getByText(CONFIRM));

    expect(dispatch).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByTestId('address-is-right'));
    await fireEvent.press(screen.getByText(CONFIRM));

    expect(dispatch).toHaveBeenCalledWith({
      type: SendBitcoinActions.SetConfirmed,
      payload: { unparsedDestination: 'alice' },
    });
  });

  it('goes back to editing the destination from the back button', async () => {
    const dispatch = await renderModal();

    await fireEvent.press(screen.getByText('Back'));

    expect(dispatch).toHaveBeenCalledWith({
      type: SendBitcoinActions.SetUnparsedDestination,
      payload: { unparsedDestination: 'alice' },
    });
  });

  it('goes back to editing the destination when the modal is dismissed', async () => {
    const dispatch = await renderModal();

    await fireEvent.press(screen.getByTestId('backdrop'));

    expect(dispatch).toHaveBeenCalledWith({
      type: SendBitcoinActions.SetUnparsedDestination,
      payload: { unparsedDestination: 'alice' },
    });
  });

  // Looks off: without a confirmation username the address reads "undefined@blink.sv".
  it('builds the address from an undefined username when none is attached', async () => {
    await renderModal({ ...confirmationState, confirmationUsernameType: undefined });

    expect(screen.getByTestId('address-is-right').props.children).toBe(
      'undefined@blink.sv is the right address.',
    );
  });
});
