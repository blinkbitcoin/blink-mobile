import TypesafeI18n from '@app/i18n/i18n-react';
import { loadLocale } from '@app/i18n/i18n-util.sync';

import { ThemeProvider } from '@rn-vui/themed';
import { fireEvent, render } from '@testing-library/react-native';
import type React from 'react';

jest.mock('react-native-modal', () => jest.requireActual('@mocks/react-native-modal-mock'));

import { DollarBalanceRestrictionModal } from '@app/components/dollar-balance-restriction-modal';

loadLocale('en');

const wrap = (ui: React.ReactElement) => (
  <ThemeProvider>
    <TypesafeI18n locale="en">{ui}</TypesafeI18n>
  </ThemeProvider>
);

describe('DollarBalanceRestrictionModal', () => {
  it('renders the title', async () => {
    const { getByText } = await render(
      wrap(<DollarBalanceRestrictionModal isVisible={true} toggleModal={jest.fn()} />),
    );

    expect(getByText('Dollar Balance is not available in your region')).toBeTruthy();
  });

  it('closes the modal when the Close button is pressed', async () => {
    const toggleModal = jest.fn();
    const { getByText } = await render(
      wrap(<DollarBalanceRestrictionModal isVisible={true} toggleModal={toggleModal} />),
    );

    await fireEvent.press(getByText('Close'));

    expect(toggleModal).toHaveBeenCalledTimes(1);
  });

  it('renders nothing when isVisible is false', async () => {
    const { queryByText } = await render(
      wrap(<DollarBalanceRestrictionModal isVisible={false} toggleModal={jest.fn()} />),
    );

    expect(queryByText('Dollar Balance is not available in your region')).toBeNull();
  });
});
