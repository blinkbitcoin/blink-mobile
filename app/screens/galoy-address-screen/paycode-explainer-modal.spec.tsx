import TypesafeI18n from '@app/i18n/i18n-react';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import { ThemeProvider } from '@rn-vui/themed';
import { fireEvent, render, screen } from '@testing-library/react-native';

jest.mock('react-native-modal', () => jest.requireActual('@mocks/react-native-modal-mock'));

import { PayCodeExplainerModal } from '@app/screens/galoy-address-screen/paycode-explainer-modal';

loadLocale('en');

const renderModal = async (modalVisible: boolean, toggleModal: () => void) =>
  render(
    <ThemeProvider>
      <TypesafeI18n locale="en">
        <PayCodeExplainerModal modalVisible={modalVisible} toggleModal={toggleModal} />
      </TypesafeI18n>
    </ThemeProvider>,
  );

describe('PayCodeExplainerModal', () => {
  it('renders nothing while hidden', async () => {
    await renderModal(false, jest.fn());

    expect(screen.queryByTestId('modal')).toBeNull();
    expect(screen.queryByText('How to use your Paycode')).toBeNull();
  });

  it('shows the title, explainer and the wallets that cannot scan a Paycode', async () => {
    await renderModal(true, jest.fn());

    expect(screen.getByText('How to use your Paycode')).toBeTruthy();
    expect(screen.getByText(/You can print your Paycode .* such as:$/s)).toBeTruthy();
    for (const wallet of ['Muun', 'Chivo', 'Strike']) {
      expect(screen.getByText(`\n• ${wallet}`)).toBeTruthy();
    }
  });

  it('calls toggleModal from the close icon and the backdrop', async () => {
    const toggleModal = jest.fn();
    await renderModal(true, toggleModal);

    await fireEvent.press(screen.getByTestId('icon-close'));
    await fireEvent.press(screen.getByTestId('backdrop'));

    expect(toggleModal).toHaveBeenCalledTimes(2);
  });
});
