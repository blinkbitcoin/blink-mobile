import { CheckboxRow } from '@app/components/card-screen/checkbox-row';
import theme from '@app/rne-theme/theme';
import { type CheckBoxProps, ThemeProvider } from '@rn-vui/themed';
import { fireEvent, render } from '@testing-library/react-native';
import type React from 'react';
import { StyleSheet, Text } from 'react-native';

/** Records the props CheckboxRow hands the themed CheckBox, which still renders. */
const mockCheckBoxProps = jest.fn();
jest.mock('@rn-vui/themed', () => {
  const ReactActual = jest.requireActual<typeof import('react')>('react');
  const actual = jest.requireActual<typeof import('@rn-vui/themed')>('@rn-vui/themed');
  const CheckBox = (props: CheckBoxProps) => {
    mockCheckBoxProps(props);
    return ReactActual.createElement(actual.CheckBox as React.ElementType, props);
  };
  return { ...actual, CheckBox };
});

const checkBoxProps = (): CheckBoxProps => mockCheckBoxProps.mock.lastCall?.[0];

const renderRow = async (checked: boolean, onPress = jest.fn()) =>
  render(
    <ThemeProvider theme={theme}>
      <CheckboxRow checked={checked} onPress={onPress}>
        <Text>I agree to the terms</Text>
      </CheckboxRow>
    </ThemeProvider>,
  );

describe('CheckboxRow', () => {
  it('renders its children beside the checkbox', async () => {
    const { getByText } = await renderRow(false);

    expect(getByText('I agree to the terms')).toBeTruthy();
  });

  it('passes checked and the ionicon checkbox icons to the CheckBox', async () => {
    await renderRow(true);

    expect(checkBoxProps()).toMatchObject({
      checked: true,
      iconType: 'ionicon',
      checkedIcon: 'checkbox',
      uncheckedIcon: 'square-outline',
    });
  });

  it('reports an unchecked state', async () => {
    await renderRow(false);

    expect(checkBoxProps().checked).toBe(false);
  });

  it('calls onPress when the checkbox is pressed', async () => {
    const onPress = jest.fn();
    const ui = await renderRow(false, onPress);

    await fireEvent.press(ui.getByRole('checkbox'));

    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('strips the checkbox padding and spaces it from the text', async () => {
    await renderRow(false);

    expect(StyleSheet.flatten(checkBoxProps().containerStyle)).toEqual({
      padding: 0,
      margin: 0,
      marginRight: 15,
      marginLeft: 0,
    });
  });

  it('lays the row out horizontally with the text taking the remaining width', async () => {
    const { getByText } = await renderRow(false);

    // Only host elements are in the tree now: the Text's parent is the text container View
    const textContainer = getByText('I agree to the terms').parent;
    const row = textContainer?.parent;

    expect(StyleSheet.flatten(textContainer?.props.style)).toEqual({ flex: 1 });
    expect(StyleSheet.flatten(row?.props.style)).toEqual({
      flexDirection: 'row',
      alignItems: 'flex-start',
    });
  });
});
