import { loadLocale } from '@app/i18n/i18n-util.sync';
import { ConfirmFeesModal } from '@app/screens/send-bitcoin-screen/confirm-fees-modal';
import { fireEvent, render, screen } from '@testing-library/react-native';

import { flushEffects } from '../../../__tests__/helpers/flush-effects';
import { ContextForScreen } from '../../../__tests__/screens/helper';

jest.mock('react-native-modal', () => jest.requireActual('@mocks/react-native-modal-mock'));

const renderModal = async (isVisible = true) => {
  const action = jest.fn();
  const cancel = jest.fn();
  await render(
    <ContextForScreen>
      <ConfirmFeesModal isVisible={isVisible} action={action} cancel={cancel} />
    </ContextForScreen>,
  );
  await flushEffects();
  return { action, cancel };
};

describe('ConfirmFeesModal', () => {
  beforeAll(() => {
    loadLocale('en');
  });

  it('shows the high fee warning with cancel and confirm buttons', async () => {
    await renderModal();

    expect(screen.getByText('High fee alert!')).toBeTruthy();
    expect(
      screen.getByText(
        'Your fee is more than 50% bigger than the amount sent. Are you sure you want to proceed?\n\nTo reduce fees, ask the receiver to accept transaction via Lightning',
      ),
    ).toBeTruthy();
    expect(screen.getByText('Cancel')).toBeTruthy();
    expect(screen.getByText("I'm 100% sure")).toBeTruthy();
  });

  it('renders nothing while hidden', async () => {
    await renderModal(false);

    expect(screen.queryByTestId('modal')).toBeNull();
    expect(screen.queryByText('High fee alert!')).toBeNull();
  });

  it('cancels from the primary button', async () => {
    const { action, cancel } = await renderModal();

    await fireEvent.press(screen.getByText('Cancel'));

    expect(cancel).toHaveBeenCalledTimes(1);
    expect(action).not.toHaveBeenCalled();
  });

  it('runs the action from the confirm button', async () => {
    const { action, cancel } = await renderModal();

    await fireEvent.press(screen.getByText("I'm 100% sure"));

    expect(action).toHaveBeenCalledTimes(1);
    expect(cancel).not.toHaveBeenCalled();
  });

  it('cancels when the modal is dismissed', async () => {
    const { action, cancel } = await renderModal();

    await fireEvent.press(screen.getByTestId('backdrop'));

    expect(cancel).toHaveBeenCalledTimes(1);
    expect(action).not.toHaveBeenCalled();
  });
});
