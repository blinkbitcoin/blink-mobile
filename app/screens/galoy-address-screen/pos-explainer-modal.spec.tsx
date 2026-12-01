import TypesafeI18n from '@app/i18n/i18n-react';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import { ThemeProvider } from '@rn-vui/themed';
import { fireEvent, render, screen } from '@testing-library/react-native';

jest.mock('react-native-modal', () => jest.requireActual('@mocks/react-native-modal-mock'));

jest.mock('@app/hooks', () => ({
  useAppConfig: () => ({ appConfig: { galoyInstance: { name: 'TestBank' } } }),
}));

import { PosExplainerModal } from '@app/screens/galoy-address-screen/pos-explainer-modal';

loadLocale('en');

const renderModal = async (modalVisible: boolean, toggleModal: () => void) =>
  render(
    <ThemeProvider>
      <TypesafeI18n locale="en">
        <PosExplainerModal modalVisible={modalVisible} toggleModal={toggleModal} />
      </TypesafeI18n>
    </ThemeProvider>,
  );

describe('PosExplainerModal', () => {
  it('renders nothing while hidden', async () => {
    await renderModal(false, jest.fn());

    expect(screen.queryByTestId('modal')).toBeNull();
    expect(screen.queryByText('How to use your Cash Register')).toBeNull();
  });

  it('shows the title and an explainer naming the configured bank', async () => {
    await renderModal(true, jest.fn());

    expect(screen.getByText('How to use your Cash Register')).toBeTruthy();
    expect(
      screen.getByText(
        'Allow people to collect payments via the Cash Register link, without accessing your wallet.\n\nThey can create invoices and payments will be sent directly to your TestBank Wallet.',
      ),
    ).toBeTruthy();
  });

  it('calls toggleModal from the close icon and the backdrop', async () => {
    const toggleModal = jest.fn();
    await renderModal(true, toggleModal);

    await fireEvent.press(screen.getByTestId('icon-close'));
    await fireEvent.press(screen.getByTestId('backdrop'));

    expect(toggleModal).toHaveBeenCalledTimes(2);
  });
});
