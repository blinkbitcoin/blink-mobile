import { loadLocale } from '@app/i18n/i18n-util.sync';
import { LanguageScreen } from '@app/screens/settings-screen/language-screen';
import { act, fireEvent, render } from '@testing-library/react-native';
import React from 'react';
import { Text as RNText, View } from 'react-native';

import { ContextForScreen } from '../../../__tests__/screens/helper';

const mockSetLanguage = jest.fn();
const mockToastShow = jest.fn();

jest.mock('@app/hooks/use-effective-language', () => ({
  useEffectiveLanguage: () => ({
    language: 'DEFAULT',
    setLanguage: mockSetLanguage,
    loading: false,
  }),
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

describe('LanguageScreen', () => {
  beforeEach(() => {
    loadLocale('en');
    jest.clearAllMocks();
  });

  it('ticks the language once it is saved', async () => {
    mockSetLanguage.mockResolvedValue(undefined);
    const { getByTestId } = await render(
      <ContextForScreen>
        <LanguageScreen />
      </ContextForScreen>,
    );

    await act(async () => {
      await fireEvent.press(getByTestId('menu-item-es'));
    });

    expect(mockSetLanguage).toHaveBeenCalledWith('es');
    expect(getByTestId('menu-select').props.accessibilityHint).toBe('es');
    expect(mockToastShow).not.toHaveBeenCalled();
  });

  it('keeps the old tick and shows an error when the save fails', async () => {
    mockSetLanguage.mockRejectedValue(new Error('Not logged in'));
    const { getByTestId } = await render(
      <ContextForScreen>
        <LanguageScreen />
      </ContextForScreen>,
    );

    await act(async () => {
      await fireEvent.press(getByTestId('menu-item-es'));
    });

    expect(getByTestId('menu-select').props.accessibilityHint).toBe('DEFAULT');
    expect(mockToastShow).toHaveBeenCalledTimes(1);
  });
});
