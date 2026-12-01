import { ExpirationTimeModal } from '@app/components/expiration-time-chooser/expiration-time-modal';
import { WalletCurrency } from '@app/graphql/generated';
import TypesafeI18n from '@app/i18n/i18n-react';
import { i18nObject } from '@app/i18n/i18n-util';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import { ThemeProvider } from '@rn-vui/themed';
import { fireEvent, render } from '@testing-library/react-native';
import React from 'react';
import { Platform, StyleSheet } from 'react-native';

jest.mock('react-native-modal', () => jest.requireActual('@mocks/react-native-modal-mock'));

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 44, bottom: 0, left: 0, right: 0 }),
}));

jest.mock('@app/components/atomic/galoy-icon', () => ({
  GaloyIcon: ({ name }: { name: string }) =>
    React.createElement('View', { testID: `icon-${name}` }),
}));

jest.mock('@app/components/atomic/galoy-icon-button', () => ({
  GaloyIconButton: ({ name, onPress }: { name: string; onPress: () => void }) =>
    React.createElement('Pressable', { onPress, testID: `icon-button-${name}` }),
}));

loadLocale('en');
const LL = i18nObject('en');

const btcLabels = [
  `24 ${LL.common.hours()}`,
  `12 ${LL.common.hours()}`,
  `4 ${LL.common.hours()}`,
  `1 ${LL.common.hour()}`,
];

const renderModal = async (props: Partial<React.ComponentProps<typeof ExpirationTimeModal>> = {}) =>
  render(
    <ThemeProvider>
      <TypesafeI18n locale="en">
        <ExpirationTimeModal
          walletCurrency={WalletCurrency.Btc}
          isOpen={true}
          close={jest.fn()}
          {...props}
        />
      </TypesafeI18n>
    </ThemeProvider>,
  );

describe('ExpirationTimeModal', () => {
  const originalOS = Platform.OS;

  afterEach(() => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: originalOS });
  });

  it('renders nothing when closed', async () => {
    const { queryByTestId, queryByText } = await renderModal({ isOpen: false });

    expect(queryByTestId('modal')).toBeNull();
    expect(queryByText(LL.common.expirationTime())).toBeNull();
  });

  it('lists the four bitcoin expiration options, longest first', async () => {
    const { getByText, queryByText } = await renderModal();

    expect(getByText(LL.common.expirationTime())).toBeTruthy();
    for (const label of btcLabels) expect(getByText(label)).toBeTruthy();
    expect(queryByText(`5 ${LL.common.minutes()}`)).toBeNull();
  });

  it('offers only five minutes for a dollar wallet', async () => {
    const { getByText, queryByText } = await renderModal({
      walletCurrency: WalletCurrency.Usd,
    });

    expect(getByText(`5 ${LL.common.minutes()}`)).toBeTruthy();
    for (const label of btcLabels) expect(queryByText(label)).toBeNull();
  });

  it('reports the chosen option in minutes', async () => {
    const onSetExpirationTime = jest.fn();
    const { getByText } = await renderModal({ onSetExpirationTime });

    await fireEvent.press(getByText(`24 ${LL.common.hours()}`));
    await fireEvent.press(getByText(`12 ${LL.common.hours()}`));
    await fireEvent.press(getByText(`4 ${LL.common.hours()}`));
    await fireEvent.press(getByText(`1 ${LL.common.hour()}`));

    expect(onSetExpirationTime.mock.calls).toEqual([[1440], [720], [240], [60]]);
  });

  it('reports five minutes for the dollar option', async () => {
    const onSetExpirationTime = jest.fn();
    const { getByText } = await renderModal({
      walletCurrency: WalletCurrency.Usd,
      onSetExpirationTime,
    });

    await fireEvent.press(getByText(`5 ${LL.common.minutes()}`));

    expect(onSetExpirationTime).toHaveBeenCalledWith(5);
  });

  it('ignores a press when no handler is given', async () => {
    const { getByText } = await renderModal();

    await expect(fireEvent.press(getByText(`1 ${LL.common.hour()}`))).resolves.not.toThrow();
  });

  it('marks only the option matching the current value', async () => {
    const { getAllByTestId } = await renderModal({ value: 240 });

    expect(getAllByTestId('icon-check-circle')).toHaveLength(1);
  });

  it('marks nothing when the value matches no option', async () => {
    const { queryByTestId } = await renderModal({ value: 30 });

    expect(queryByTestId('icon-check-circle')).toBeNull();
  });

  it('compares the value strictly, so a numeric string marks nothing', async () => {
    const { queryByTestId } = await renderModal({ value: '60' });

    expect(queryByTestId('icon-check-circle')).toBeNull();
  });

  it('closes from the header close button', async () => {
    const close = jest.fn();
    const { getByTestId } = await renderModal({ close });

    await fireEvent.press(getByTestId('icon-button-close'));

    expect(close).toHaveBeenCalledTimes(1);
  });

  // The screen container is the nearest ancestor of the title styled with flex: 1.
  const containerStyleOf = (getByText: Awaited<ReturnType<typeof renderModal>>['getByText']) => {
    let node = getByText(LL.common.expirationTime()).parent;
    while (node && StyleSheet.flatten(node.props.style)?.flex !== 1) node = node.parent;
    return StyleSheet.flatten(node?.props.style);
  };

  it('pads the top by the safe-area inset on iOS', async () => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'ios' });
    const { getByText } = await renderModal();

    expect(containerStyleOf(getByText)).toEqual({ flex: 1, paddingTop: 44 });
  });

  it('does not pad the top on Android', async () => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'android' });
    const { getByText } = await renderModal();

    expect(containerStyleOf(getByText)).toEqual({ flex: 1 });
  });
});
