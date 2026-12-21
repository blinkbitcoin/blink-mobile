import { CheckboxRow } from '@app/components/checkbox-row';
import { fireEvent, render, within } from '@testing-library/react-native';
import type React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { JsonElement as ReactTestRendererJSON } from 'test-renderer';

jest.mock('@app/components/atomic/blink-icon', () => ({
  BlinkIcon: ({ name, ...props }: { name: string }) => (
    <View {...props} testID={`blink-icon-${name}`} />
  ),
}));

/** backgroundDefault and textOnAccent share a value in the real palette, so they get
 *  distinct sentinels here to show which one the checkmark picks. */
jest.mock('@rn-vui/themed', () => {
  const colors = {
    backgroundDefault: 'backgroundDefault',
    textOnAccent: 'textOnAccent',
    accent: '#0066FF',
    textDisabled: '#CCCCCC',
    textOnBackground: '#000000',
  };
  return {
    Text: (props: React.ComponentProps<typeof Text>) => <Text {...props} />,
    useTheme: () => ({ theme: { colors } }),
    makeStyles:
      (factory: (theme: { colors: typeof colors }, props: object) => object) => (props: object) =>
        factory({ colors }, props),
  };
});

describe('CheckboxRow', () => {
  const defaultProps = {
    label: 'I agree to the terms and conditions',
    isChecked: false,
    onPress: jest.fn(),
  };

  beforeEach(jest.clearAllMocks);

  describe('rendering', () => {
    it('renders without crashing', async () => {
      const { toJSON } = await render(<CheckboxRow {...defaultProps} />);

      expect(toJSON()).toBeTruthy();
    });

    it('displays label', async () => {
      const { getByText } = await render(<CheckboxRow {...defaultProps} />);

      expect(getByText('I agree to the terms and conditions')).toBeTruthy();
    });

    it('has accessibility role checkbox', async () => {
      const { getByRole } = await render(<CheckboxRow {...defaultProps} />);

      expect(getByRole('checkbox')).toBeTruthy();
    });

    it('has correct accessibility state when unchecked', async () => {
      const { getByRole } = await render(<CheckboxRow {...defaultProps} isChecked={false} />);

      const checkbox = getByRole('checkbox');
      expect(checkbox.props.accessibilityState).toEqual({ checked: false });
    });

    it('has correct accessibility state when checked', async () => {
      const { getByRole } = await render(<CheckboxRow {...defaultProps} isChecked={true} />);

      const checkbox = getByRole('checkbox');
      expect(checkbox.props.accessibilityState).toEqual({ checked: true });
    });
  });

  it('draws the checkmark in textOnAccent, the role for content on an accent fill', async () => {
    const { getByTestId } = await render(<CheckboxRow {...defaultProps} isChecked={true} />);

    expect(getByTestId('blink-icon-check').props.color).toBe('textOnAccent');
  });

  describe('interactions', () => {
    it('calls onPress when pressed', async () => {
      const { getByRole } = await render(<CheckboxRow {...defaultProps} />);

      await fireEvent.press(getByRole('checkbox'));

      expect(defaultProps.onPress).toHaveBeenCalledTimes(1);
    });

    it('calls onPress on each press', async () => {
      const { getByRole } = await render(<CheckboxRow {...defaultProps} />);

      await fireEvent.press(getByRole('checkbox'));
      await fireEvent.press(getByRole('checkbox'));

      expect(defaultProps.onPress).toHaveBeenCalledTimes(2);
    });
  });

  describe('centered prop', () => {
    it('applies centered styles when centered is true', async () => {
      const { getByRole } = await render(<CheckboxRow {...defaultProps} centered />);

      const checkbox = getByRole('checkbox');
      const containerStyles = checkbox.props.style;
      expect(containerStyles).toEqual(
        expect.arrayContaining([expect.objectContaining({ alignSelf: 'center' })]),
      );
    });

    it('does not apply centered styles by default', async () => {
      const { getByRole } = await render(<CheckboxRow {...defaultProps} />);

      const checkbox = getByRole('checkbox');
      const containerStyles = checkbox.props.style;
      expect(containerStyles).not.toEqual(
        expect.arrayContaining([expect.objectContaining({ alignSelf: 'center' })]),
      );
    });
  });

  it('fades the row and ignores presses when disabled', async () => {
    const { getByRole } = await render(<CheckboxRow {...defaultProps} disabled />);

    await fireEvent.press(getByRole('checkbox'));

    expect(StyleSheet.flatten(getByRole('checkbox').props.style)).toMatchObject({
      opacity: 0.5,
    });
    expect(defaultProps.onPress).not.toHaveBeenCalled();
  });

  describe('spacing', () => {
    it('keeps 10 between the box and the label and a 20 line by default', async () => {
      const { getByRole, getByText } = await render(<CheckboxRow {...defaultProps} />);

      expect(StyleSheet.flatten(getByRole('checkbox').props.style)).toMatchObject({
        gap: 10,
      });
      expect(StyleSheet.flatten(getByText(defaultProps.label).props.style)).toMatchObject({
        lineHeight: 20,
      });
    });

    it('takes the gap and the line height it is given', async () => {
      const { getByRole, getByText } = await render(
        <CheckboxRow {...defaultProps} gap={14} labelLineHeight={16} />,
      );

      expect(StyleSheet.flatten(getByRole('checkbox').props.style)).toMatchObject({
        gap: 14,
      });
      expect(StyleSheet.flatten(getByText(defaultProps.label).props.style)).toMatchObject({
        lineHeight: 16,
      });
    });
  });

  /** A screen reader reads whatever sits inside an accessible element as that element, so
   *  a link inside the checkbox could be neither reached nor opened on its own. */
  describe('rich label', () => {
    const onLinkPress = jest.fn();
    /** The row is the rendered tree's root: the box and the label are its children. */
    const rowOf = (tree: ReturnType<Awaited<ReturnType<typeof render>>['toJSON']>) =>
      tree as ReactTestRendererJSON;
    const renderRichRow = (props: { isChecked?: boolean; disabled?: boolean } = {}) =>
      render(
        <CheckboxRow
          isChecked={props.isChecked ?? false}
          disabled={props.disabled}
          onPress={defaultProps.onPress}
          gap={14}
          labelLineHeight={16}
          testID="fee-schedule-box"
        >
          I agree to the{' '}
          <Text accessibilityRole="link" onPress={onLinkPress}>
            Fee Schedule
          </Text>
          {null}
        </CheckboxRow>,
      );

    it('names the box after the words the label shows', async () => {
      const { getByRole } = await renderRichRow();

      expect(getByRole('checkbox', { name: 'I agree to the Fee Schedule' })).toBeTruthy();
    });

    it("keeps a number the label shows in the box's name", async () => {
      const { getByRole } = await render(
        <CheckboxRow isChecked={false} onPress={defaultProps.onPress}>
          I accept the {2} documents
        </CheckboxRow>,
      );

      expect(getByRole('checkbox', { name: 'I accept the 2 documents' })).toBeTruthy();
    });

    it('sets the label beside the box, with each link as an element of its own', async () => {
      const { getByRole, getByText } = await renderRichRow();

      const checkbox = getByRole('checkbox');
      expect(within(checkbox).queryByRole('link')).toBeNull();
      expect(within(checkbox).queryByText(/Fee Schedule/)).toBeNull();
      expect(getByRole('link', { name: 'Fee Schedule' })).toBeTruthy();
      expect(getByText('I agree to the Fee Schedule')).toBeTruthy();
    });

    it('opens a link without toggling the box', async () => {
      const { getByRole } = await renderRichRow();

      await fireEvent.press(getByRole('link', { name: 'Fee Schedule' }));

      expect(onLinkPress).toHaveBeenCalledTimes(1);
      expect(defaultProps.onPress).not.toHaveBeenCalled();
    });

    it('toggles from the box, without opening a link', async () => {
      const { getByTestId } = await renderRichRow();

      await fireEvent.press(getByTestId('fee-schedule-box'));

      expect(defaultProps.onPress).toHaveBeenCalledTimes(1);
      expect(onLinkPress).not.toHaveBeenCalled();
    });

    /** The box alone is a small target, so the prose beside it toggles too, as the
     *  whole row does on a plain label. */
    it("toggles from the label's prose, without opening a link", async () => {
      const { getByText } = await renderRichRow();

      const prose = getByText('I agree to the Fee Schedule');
      expect(prose.props.onPress).toEqual(expect.any(Function));
      await fireEvent.press(prose);

      expect(defaultProps.onPress).toHaveBeenCalledTimes(1);
      expect(onLinkPress).not.toHaveBeenCalled();
    });

    it('reports whether the box is checked', async () => {
      const { getByRole } = await renderRichRow({ isChecked: true });

      expect(getByRole('checkbox', { checked: true })).toBeTruthy();
      expect(getByRole('checkbox').props.accessibilityState).toEqual({
        checked: true,
        disabled: undefined,
      });
    });

    it("keeps the row's spacing and the label's line height", async () => {
      const { toJSON, getByText } = await renderRichRow();

      expect(StyleSheet.flatten(rowOf(toJSON()).props.style)).toMatchObject({ gap: 14 });
      expect(
        StyleSheet.flatten(getByText('I agree to the Fee Schedule').props.style),
      ).toMatchObject({ lineHeight: 16 });
    });

    /** The prose loses its press outright: a press on it would otherwise reach the row's
     *  own handler in the test renderer, which climbs past the native responder. */
    it('fades the row and refuses the box and the prose when disabled', async () => {
      const { getByRole, getByText, toJSON } = await renderRichRow({ disabled: true });

      await fireEvent.press(getByRole('checkbox', { disabled: true }));

      expect(defaultProps.onPress).not.toHaveBeenCalled();
      expect(getByText('I agree to the Fee Schedule').props.onPress).toBeUndefined();
      expect(StyleSheet.flatten(rowOf(toJSON()).props.style)).toMatchObject({
        opacity: 0.5,
      });
    });

    /** The documents can still be read while the row waits. */
    it('keeps the links open when disabled', async () => {
      const { getByRole } = await renderRichRow({ disabled: true });

      await fireEvent.press(getByRole('link', { name: 'Fee Schedule' }));

      expect(onLinkPress).toHaveBeenCalledTimes(1);
      expect(defaultProps.onPress).not.toHaveBeenCalled();
    });
  });

  describe('edge cases', () => {
    it('renders with long label text', async () => {
      const longLabel =
        'This is a very long label text that should still render correctly even when it spans multiple lines in the component layout';

      const { getByText } = await render(<CheckboxRow {...defaultProps} label={longLabel} />);

      expect(getByText(longLabel)).toBeTruthy();
    });
  });
});
