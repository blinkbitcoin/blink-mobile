import TypesafeI18n from '@app/i18n/i18n-react';
import { loadLocale } from '@app/i18n/i18n-util.sync';

import { ThemeProvider } from '@rn-vui/themed';
import { fireEvent, render } from '@testing-library/react-native';
import type React from 'react';

jest.mock('react-native-modal', () => jest.requireActual('@mocks/react-native-modal-mock'));

import { DollarBalanceMigrationModal } from '@app/components/dollar-balance-migration-modal';

loadLocale('en');

const TITLE = 'We cannot migrate your Dollar Balance';

const wrap = (ui: React.ReactElement) => (
  <ThemeProvider>
    <TypesafeI18n locale="en">{ui}</TypesafeI18n>
  </ThemeProvider>
);

describe('DollarBalanceMigrationModal', () => {
  it('renders the title and body', async () => {
    const { getByText } = await render(
      wrap(
        <DollarBalanceMigrationModal
          isVisible={true}
          toggleModal={jest.fn()}
          onTransfer={jest.fn()}
        />,
      ),
    );

    expect(getByText(TITLE)).toBeTruthy();
    expect(
      getByText(
        'Empty your Dollar Balance first. You can transfer to your Bitcoin Balance in Blink or elsewhere.',
      ),
    ).toBeTruthy();
  });

  /** The two-button variant is gone: the only action is the conversion, offered to every
   *  affected user, so a dead-end Close is never shown. */
  it('runs the transfer action from the single primary button', async () => {
    const toggleModal = jest.fn();
    const onTransfer = jest.fn();
    const { getByText, queryByText } = await render(
      wrap(
        <DollarBalanceMigrationModal
          isVisible={true}
          toggleModal={toggleModal}
          onTransfer={onTransfer}
        />,
      ),
    );

    expect(queryByText('Close')).toBeNull();
    await fireEvent.press(getByText('Transfer'));

    expect(onTransfer).toHaveBeenCalledTimes(1);
    expect(toggleModal).not.toHaveBeenCalled();
  });

  it('closes the modal from the X icon', async () => {
    const toggleModal = jest.fn();
    const { getByTestId } = await render(
      wrap(
        <DollarBalanceMigrationModal
          isVisible={true}
          toggleModal={toggleModal}
          onTransfer={jest.fn()}
        />,
      ),
    );

    await fireEvent.press(getByTestId('icon-close'));

    expect(toggleModal).toHaveBeenCalledTimes(1);
  });

  /** On a screen whose only way forward is the conversion (the commit screen), the close is
   *  suppressed so the modal cannot be dismissed into a dead end. */
  it('hides the X icon when the close button is suppressed', async () => {
    const { queryByTestId } = await render(
      wrap(
        <DollarBalanceMigrationModal
          isVisible={true}
          toggleModal={jest.fn()}
          onTransfer={jest.fn()}
          showCloseIconButton={false}
        />,
      ),
    );

    expect(queryByTestId('icon-close')).toBeNull();
  });

  it('renders nothing when isVisible is false', async () => {
    const { queryByText } = await render(
      wrap(
        <DollarBalanceMigrationModal
          isVisible={false}
          toggleModal={jest.fn()}
          onTransfer={jest.fn()}
        />,
      ),
    );

    expect(queryByText(TITLE)).toBeNull();
  });
});
