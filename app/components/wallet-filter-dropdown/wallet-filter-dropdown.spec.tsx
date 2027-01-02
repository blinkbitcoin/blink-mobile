import { WalletCurrency } from '@app/graphql/generated';
import TypesafeI18n from '@app/i18n/i18n-react';
import { i18nObject } from '@app/i18n/i18n-util';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import { ThemeProvider } from '@rn-vui/themed';
import { fireEvent, render, within } from '@testing-library/react-native';
import type React from 'react';

// The shared modal mock has no hook for onModalHide, and the dropdown only
// reports a selection once the modal has finished hiding, so this stand-in
// exposes it as a pressable.
jest.mock('react-native-modal', () => {
  const ReactActual = jest.requireActual<typeof import('react')>('react');
  const RN = jest.requireActual<typeof import('react-native')>('react-native');
  const ModalStandIn = ({
    children,
    isVisible,
    onBackdropPress,
    onBackButtonPress,
    onModalHide,
  }: {
    children?: React.ReactNode;
    isVisible?: boolean;
    onBackdropPress?: () => void;
    onBackButtonPress?: () => void;
    onModalHide?: () => void;
  }) =>
    ReactActual.createElement(
      RN.View,
      null,
      ReactActual.createElement(RN.Pressable, {
        testID: 'modal-hidden',
        onPress: onModalHide,
      }),
      isVisible
        ? ReactActual.createElement(
            RN.View,
            { testID: 'modal' },
            ReactActual.createElement(RN.Pressable, {
              testID: 'backdrop',
              onPress: onBackdropPress,
            }),
            ReactActual.createElement(RN.Pressable, {
              testID: 'back-button',
              onPress: onBackButtonPress,
            }),
            children,
          )
        : null,
    );
  return { __esModule: true, default: ModalStandIn };
});

import {
  WalletFilterDropdown,
  type WalletValues,
} from '@app/components/wallet-filter-dropdown/wallet-filter-dropdown';

loadLocale('en');
const LL = i18nObject('en');

const renderDropdown = async (props: React.ComponentProps<typeof WalletFilterDropdown> = {}) =>
  render(
    <ThemeProvider>
      <TypesafeI18n locale="en">
        <WalletFilterDropdown {...props} />
      </TypesafeI18n>
    </ThemeProvider>,
  );

describe('WalletFilterDropdown', () => {
  it('shows all accounts by default with the modal closed', async () => {
    const { getByTestId, getByText, queryByTestId } = await renderDropdown();

    expect(
      within(getByTestId('wallet-filter-dropdown')).getByText(LL.common.allAccounts()),
    ).toBeTruthy();
    expect(getByText(LL.common.allAccounts())).toBeTruthy();
    expect(queryByTestId('modal')).toBeNull();
  });

  it('shows the selected currency pill on the field', async () => {
    const { getByTestId } = await renderDropdown({ selected: WalletCurrency.Usd });

    expect(
      within(getByTestId('wallet-filter-dropdown')).getByText(LL.common.dollar()),
    ).toBeTruthy();
  });

  it('lists every wallet option when opened', async () => {
    const { getByTestId } = await renderDropdown({ selected: WalletCurrency.Btc });

    await fireEvent.press(getByTestId('wallet-filter-dropdown'));

    const modal = within(getByTestId('modal'));
    expect(modal.getByText(LL.common.allAccounts())).toBeTruthy();
    expect(modal.getByText(LL.common.bitcoin())).toBeTruthy();
    expect(modal.getByText(LL.common.dollar())).toBeTruthy();
  });

  it('reports the picked option only after the modal has hidden', async () => {
    const onSelectionChange = jest.fn();
    const { getByTestId, queryByTestId } = await renderDropdown({ onSelectionChange });

    await fireEvent.press(getByTestId('wallet-filter-dropdown'));
    await fireEvent.press(within(getByTestId('modal')).getByText(LL.common.bitcoin()));

    expect(queryByTestId('modal')).toBeNull();
    // The field already shows the pending pick before the parent hears of it
    expect(
      within(getByTestId('wallet-filter-dropdown')).getByText(LL.common.bitcoin()),
    ).toBeTruthy();
    expect(onSelectionChange).not.toHaveBeenCalled();

    await fireEvent.press(getByTestId('modal-hidden'));
    expect(onSelectionChange).toHaveBeenCalledWith(WalletCurrency.Btc);

    // A second hide without a new pick reports nothing
    await fireEvent.press(getByTestId('modal-hidden'));
    expect(onSelectionChange).toHaveBeenCalledTimes(1);
  });

  it('can pick all accounts and the dollar wallet', async () => {
    const onSelectionChange = jest.fn();
    const { getByTestId } = await renderDropdown({
      selected: WalletCurrency.Btc,
      onSelectionChange,
    });

    await fireEvent.press(getByTestId('wallet-filter-dropdown'));
    await fireEvent.press(within(getByTestId('modal')).getByText(LL.common.allAccounts()));
    await fireEvent.press(getByTestId('modal-hidden'));

    await fireEvent.press(getByTestId('wallet-filter-dropdown'));
    await fireEvent.press(within(getByTestId('modal')).getByText(LL.common.dollar()));
    await fireEvent.press(getByTestId('modal-hidden'));

    expect(onSelectionChange.mock.calls).toEqual([['ALL'], [WalletCurrency.Usd]]);
  });

  it('falls back to the selected prop once a pick is reported without a change handler', async () => {
    const { getByTestId } = await renderDropdown();

    await fireEvent.press(getByTestId('wallet-filter-dropdown'));
    await fireEvent.press(within(getByTestId('modal')).getByText(LL.common.dollar()));
    const field = () => within(getByTestId('wallet-filter-dropdown'));
    expect(field().getByText(LL.common.dollar())).toBeTruthy();

    // The field is controlled by `selected`: once the pending pick is cleared it
    // shows the prop again, so without a handler the pick does not stick.
    await expect(fireEvent.press(getByTestId('modal-hidden'))).resolves.toBeUndefined();
    expect(field().getByText(LL.common.allAccounts())).toBeTruthy();
  });

  it('closes from the backdrop and the back button without reporting', async () => {
    const onSelectionChange = jest.fn();
    const { getByTestId, queryByTestId } = await renderDropdown({ onSelectionChange });

    await fireEvent.press(getByTestId('wallet-filter-dropdown'));
    await fireEvent.press(getByTestId('backdrop'));
    expect(queryByTestId('modal')).toBeNull();

    await fireEvent.press(getByTestId('wallet-filter-dropdown'));
    await fireEvent.press(getByTestId('back-button'));
    expect(queryByTestId('modal')).toBeNull();

    await fireEvent.press(getByTestId('modal-hidden'));
    expect(onSelectionChange).not.toHaveBeenCalled();
  });

  it('does not open while loading and dims the field', async () => {
    const { getByTestId, queryByTestId } = await renderDropdown({ loading: true });

    await fireEvent.press(getByTestId('wallet-filter-dropdown'));

    expect(queryByTestId('modal')).toBeNull();
    expect(getByTestId('wallet-filter-dropdown')).toHaveStyle({ opacity: 0.5 });
  });

  it('renders nothing for a selection that is not a known option', async () => {
    const { toJSON } = await renderDropdown({ selected: 'EUR' as WalletValues });

    expect(toJSON()).toBeNull();
  });
});
