import { CheckboxRow } from '@app/components/card-screen/checkbox-row';
import theme from '@app/rne-theme/theme';
import { CheckBox, ThemeProvider } from '@rn-vui/themed';
import { fireEvent, render } from '@testing-library/react-native';
import type React from 'react';
import { StyleSheet, Text } from 'react-native';

// CheckBox is typed as a union the UNSAFE_ queries do not accept
const CheckBoxType = CheckBox as React.ComponentType<object>;

const renderRow = (checked: boolean, onPress = jest.fn()) =>
  render(
    <ThemeProvider theme={theme}>
      <CheckboxRow checked={checked} onPress={onPress}>
        <Text>I agree to the terms</Text>
      </CheckboxRow>
    </ThemeProvider>,
  );

describe('CheckboxRow', () => {
  it('renders its children beside the checkbox', () => {
    const { getByText } = renderRow(false);

    expect(getByText('I agree to the terms')).toBeTruthy();
  });

  it('passes checked and the ionicon checkbox icons to the CheckBox', () => {
    const ui = renderRow(true);

    expect(ui.UNSAFE_getByType(CheckBoxType).props).toMatchObject({
      checked: true,
      iconType: 'ionicon',
      checkedIcon: 'checkbox',
      uncheckedIcon: 'square-outline',
    });
  });

  it('reports an unchecked state', () => {
    const ui = renderRow(false);

    expect(ui.UNSAFE_getByType(CheckBoxType).props.checked).toBe(false);
  });

  it('calls onPress when the checkbox is pressed', () => {
    const onPress = jest.fn();
    const ui = renderRow(false, onPress);

    fireEvent.press(ui.UNSAFE_getByType(CheckBoxType));

    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('strips the checkbox padding and spaces it from the text', () => {
    const ui = renderRow(false);

    expect(StyleSheet.flatten(ui.UNSAFE_getByType(CheckBoxType).props.containerStyle)).toEqual({
      padding: 0,
      margin: 0,
      marginRight: 15,
      marginLeft: 0,
    });
  });

  it('lays the row out horizontally with the text taking the remaining width', () => {
    const { getByText } = renderRow(false);

    const textContainer = getByText('I agree to the terms').parent?.parent;
    const row = textContainer?.parent?.parent;

    expect(StyleSheet.flatten(textContainer?.props.style)).toEqual({ flex: 1 });
    expect(StyleSheet.flatten(row?.props.style)).toEqual({
      flexDirection: 'row',
      alignItems: 'flex-start',
    });
  });
});
