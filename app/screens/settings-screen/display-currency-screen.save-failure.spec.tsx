import { loadLocale } from '@app/i18n/i18n-util.sync';
import { DisplayCurrencyScreen } from '@app/screens/settings-screen/display-currency-screen';
import { act, fireEvent, render } from '@testing-library/react-native';
import React from 'react';
import { Text as RNText, View } from 'react-native';

import { ContextForScreen } from '../../../__tests__/screens/helper';

const mockSetDisplayCurrency = jest.fn();
const mockToastShow = jest.fn();

jest.mock('@app/hooks/use-effective-display-currency', () => ({
  useEffectiveDisplayCurrency: () => ({
    displayCurrency: 'USD',
    setDisplayCurrency: mockSetDisplayCurrency,
    loading: false,
  }),
}));

// One array for every render: a new one each time re-runs the screen's list effect forever.
const mockCurrencyList = [
  { id: 'USD', name: 'US Dollar', flag: '' },
  { id: 'EUR', name: 'Euro', flag: '' },
];

jest.mock('@app/hooks/use-currency-list', () => ({
  useCurrencyList: () => ({ currencyList: mockCurrencyList, loading: false }),
}));

jest.mock('@app/utils/toast', () => ({
  toastShow: (...args: unknown[]) => mockToastShow(...args),
}));

jest.mock('@app/components/menu-select', () => ({
  MenuSelect: ({
    value,
    onChange,
    children,
  }: {
    value: string;
    onChange: (value: string) => Promise<void>;
    children: React.ReactNode;
  }) => (
    <View testID="menu-select" accessibilityHint={value}>
      {React.Children.map(children, (child) => {
        if (React.isValidElement(child)) {
          const childProps = child.props as { value: string };
          return (
            <RNText
              testID={`menu-item-${childProps.value}`}
              onPress={() => onChange(childProps.value)}
            />
          );
        }
        return child;
      })}
    </View>
  ),
  MenuSelectItem: () => null,
}));

describe('DisplayCurrencyScreen', () => {
  beforeEach(() => {
    loadLocale('en');
    jest.clearAllMocks();
  });

  it('ticks the currency once it is saved', async () => {
    mockSetDisplayCurrency.mockResolvedValue(undefined);
    const { getByTestId } = await render(
      <ContextForScreen>
        <DisplayCurrencyScreen />
      </ContextForScreen>,
    );

    await act(async () => {
      await fireEvent.press(getByTestId('menu-item-EUR'));
    });

    expect(mockSetDisplayCurrency).toHaveBeenCalledWith('EUR');
    expect(getByTestId('menu-select').props.accessibilityHint).toBe('EUR');
    expect(mockToastShow).not.toHaveBeenCalled();
  });

  it('keeps the old tick and shows an error when the save fails', async () => {
    mockSetDisplayCurrency.mockRejectedValue(new Error('Not logged in'));
    const { getByTestId } = await render(
      <ContextForScreen>
        <DisplayCurrencyScreen />
      </ContextForScreen>,
    );

    await act(async () => {
      await fireEvent.press(getByTestId('menu-item-EUR'));
    });

    expect(getByTestId('menu-select').props.accessibilityHint).toBe('USD');
    expect(mockToastShow).toHaveBeenCalledTimes(1);
  });
});
