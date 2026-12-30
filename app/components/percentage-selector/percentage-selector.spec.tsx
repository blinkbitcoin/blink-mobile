import { PercentageSelector } from '@app/components/percentage-selector/percentage-selector';
import { haptics } from '@app/utils/haptics';
import { fireEvent, render, screen } from '@testing-library/react-native';
import type React from 'react';
import { Text as ReactNativeText, StyleSheet } from 'react-native';

jest.mock('@app/utils/haptics', () => ({ haptics: { select: jest.fn() } }));

jest.mock('@rn-vui/themed', () => ({
  Text: (props: React.ComponentProps<typeof ReactNativeText>) => <ReactNativeText {...props} />,
  useTheme: () => ({
    theme: {
      colors: {
        accent: 'accent',
        surfaceInteractive: 'surfaceInteractive',
      },
    },
  }),
  /** The real styles, run on sentinel colours: backgroundDefault and textOnAccent share
   *  a value in the palette, so only distinct names show which one a style picked. */
  makeStyles: (factory: (theme: { colors: Record<string, string> }) => object) => () =>
    factory({
      colors: {
        accent: 'accent',
        surfaceInteractive: 'surfaceInteractive',
        backgroundDefault: 'backgroundDefault',
        textOnAccent: 'textOnAccent',
      },
    }),
}));

describe('PercentageSelector', () => {
  const mockOnSelect = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('renders default percentage options', async () => {
    const { getByText } = await render(
      <PercentageSelector isLocked={false} loadingPercent={null} onSelect={mockOnSelect} />,
    );

    expect(getByText('25%')).toBeTruthy();
    expect(getByText('50%')).toBeTruthy();
    expect(getByText('75%')).toBeTruthy();
    expect(getByText('100%')).toBeTruthy();
  });

  it('renders custom percentage options', async () => {
    const customOptions = [10, 20, 30];
    const { getByText, queryByText } = await render(
      <PercentageSelector
        isLocked={false}
        loadingPercent={null}
        onSelect={mockOnSelect}
        options={customOptions}
      />,
    );

    expect(getByText('10%')).toBeTruthy();
    expect(getByText('20%')).toBeTruthy();
    expect(getByText('30%')).toBeTruthy();
    expect(queryByText('25%')).toBeNull();
  });

  it('labels options with formatLabel instead of a percentage', async () => {
    const { getByText, queryByText } = await render(
      <PercentageSelector
        isLocked={false}
        loadingPercent={null}
        onSelect={mockOnSelect}
        options={[30, 90]}
        formatLabel={(days) => `${days} days`}
      />,
    );

    expect(getByText('30 days')).toBeTruthy();
    expect(getByText('90 days')).toBeTruthy();
    expect(queryByText('30%')).toBeNull();
  });

  it('labels each chip for screen readers with its visible label, not the test ID', async () => {
    const { getByTestId, getByLabelText } = await render(
      <PercentageSelector
        isLocked={false}
        loadingPercent={null}
        onSelect={mockOnSelect}
        options={[30, 0]}
        formatLabel={(days) => (days === 0 ? 'Never' : `${days} days`)}
        testIdPrefix="expiry"
      />,
    );

    expect(getByTestId('expiry-30%').props.accessibilityLabel).toBe('30 days');
    expect(getByTestId('expiry-0%').props.accessibilityLabel).toBe('Never');
    expect(getByTestId('expiry-0%').props.accessibilityRole).toBe('button');

    await fireEvent.press(getByLabelText('Never'));
    expect(mockOnSelect).toHaveBeenCalledWith(0);
  });

  it('labels default chips as percentages for screen readers', async () => {
    const { getByTestId } = await render(
      <PercentageSelector isLocked={false} loadingPercent={null} onSelect={mockOnSelect} />,
    );

    expect(getByTestId('convert-25%').props.accessibilityLabel).toBe('25%');
  });

  it('marks a loading chip as busy', async () => {
    const { getByTestId } = await render(
      <PercentageSelector isLocked={false} loadingPercent={75} onSelect={mockOnSelect} />,
    );

    expect(getByTestId('convert-75%').props.accessibilityState.busy).toBe(true);
    expect(getByTestId('convert-25%').props.accessibilityState.busy).toBe(false);
  });

  it('calls onSelect when a percentage button is pressed', async () => {
    const { getByText } = await render(
      <PercentageSelector isLocked={false} loadingPercent={null} onSelect={mockOnSelect} />,
    );

    await fireEvent.press(getByText('50%'));

    expect(mockOnSelect).toHaveBeenCalledWith(50);
    expect(mockOnSelect).toHaveBeenCalledTimes(1);
  });

  it('does not call onSelect when isLocked is true', async () => {
    const { getByText } = await render(
      <PercentageSelector isLocked={true} loadingPercent={null} onSelect={mockOnSelect} />,
    );

    await fireEvent.press(getByText('50%'));

    expect(mockOnSelect).not.toHaveBeenCalled();
  });

  describe('select haptic', () => {
    it('fires once per chip press, before the selection', async () => {
      const order: string[] = [];
      jest.mocked(haptics.select).mockImplementation(() => order.push('haptic'));
      mockOnSelect.mockImplementation(() => order.push('select'));
      await render(
        <PercentageSelector isLocked={false} loadingPercent={null} onSelect={mockOnSelect} />,
      );

      await fireEvent.press(screen.getByText('25%'));
      await fireEvent.press(screen.getByText('100%'));

      expect(haptics.select).toHaveBeenCalledTimes(2);
      expect(order).toEqual(['haptic', 'select', 'haptic', 'select']);
    });

    it('stays silent on a locked chip', async () => {
      await render(
        <PercentageSelector isLocked={true} loadingPercent={null} onSelect={mockOnSelect} />,
      );

      await fireEvent.press(screen.getByText('50%'));

      expect(haptics.select).not.toHaveBeenCalled();
    });

    it('stays silent on a disabled option', async () => {
      await render(
        <PercentageSelector
          isLocked={false}
          loadingPercent={null}
          onSelect={mockOnSelect}
          disabledOptions={[100]}
        />,
      );

      await fireEvent.press(screen.getByText('100%'));

      expect(haptics.select).not.toHaveBeenCalled();
    });
  });

  it('shows ActivityIndicator when loadingPercent matches option', async () => {
    const { getByTestId, queryByText } = await render(
      <PercentageSelector
        isLocked={false}
        loadingPercent={75}
        onSelect={mockOnSelect}
        testIdPrefix="test"
      />,
    );

    expect(getByTestId('test-75%')).toBeTruthy();
    // The label stays mounted under the spinner so the chip keeps its width, but hidden.
    expect(StyleSheet.flatten(queryByText('75%')?.props.style).opacity).toBe(0);
    expect(screen.container.queryAll((node) => node.type === 'ActivityIndicator')[0]).toBeTruthy();
  });

  it('shows percentage text when not loading', async () => {
    const { getByText } = await render(
      <PercentageSelector isLocked={false} loadingPercent={25} onSelect={mockOnSelect} />,
    );

    expect(getByText('50%')).toBeTruthy();
    expect(getByText('75%')).toBeTruthy();
    expect(getByText('100%')).toBeTruthy();
  });

  it('uses default testIdPrefix when not provided', async () => {
    const { getByTestId } = await render(
      <PercentageSelector isLocked={false} loadingPercent={null} onSelect={mockOnSelect} />,
    );

    expect(getByTestId('convert-25%')).toBeTruthy();
  });

  it('uses custom testIdPrefix when provided', async () => {
    const { getByTestId } = await render(
      <PercentageSelector
        isLocked={false}
        loadingPercent={null}
        onSelect={mockOnSelect}
        testIdPrefix="custom"
      />,
    );

    expect(getByTestId('custom-25%')).toBeTruthy();
  });

  it('marks the selected percentage as pressed and leaves the rest unpressed', async () => {
    const { getByTestId } = await render(
      <PercentageSelector
        isLocked={false}
        loadingPercent={null}
        selectedPercent={100}
        onSelect={mockOnSelect}
        testIdPrefix="convert"
      />,
    );

    expect(getByTestId('convert-100%').props.accessibilityState.selected).toBe(true);
    expect(getByTestId('convert-50%').props.accessibilityState.selected).toBe(false);
  });

  it('does not mark a chip as pressed while it is loading', async () => {
    const { getByTestId } = await render(
      <PercentageSelector
        isLocked={false}
        loadingPercent={100}
        selectedPercent={100}
        onSelect={mockOnSelect}
        testIdPrefix="convert"
      />,
    );

    expect(getByTestId('convert-100%').props.accessibilityState.selected).toBe(false);
  });

  it('disables the chips in disabledOptions while the rest stay tappable', async () => {
    const { getByText, getByTestId } = await render(
      <PercentageSelector
        isLocked={false}
        loadingPercent={null}
        onSelect={mockOnSelect}
        disabledOptions={[25, 50, 75]}
        testIdPrefix="convert"
      />,
    );

    expect(getByTestId('convert-25%').props.accessibilityState.disabled).toBe(true);
    expect(getByTestId('convert-100%').props.accessibilityState.disabled).toBe(false);

    await fireEvent.press(getByText('25%'));
    expect(mockOnSelect).not.toHaveBeenCalled();

    await fireEvent.press(getByText('100%'));
    expect(mockOnSelect).toHaveBeenCalledWith(100);
  });

  it('labels the selected chip in textOnAccent and the rest in accent', async () => {
    const { getByText } = await render(
      <PercentageSelector
        isLocked={false}
        loadingPercent={null}
        selectedPercent={50}
        onSelect={mockOnSelect}
      />,
    );

    expect(StyleSheet.flatten(getByText('50%').props.style).color).toBe('textOnAccent');
    expect(StyleSheet.flatten(getByText('25%').props.style).color).toBe('accent');
  });

  /** Each chip used to be read as its test-ID prefix ("send", "convert"). */
  it('reads each chip as its percentage', async () => {
    const { getByLabelText, queryByLabelText } = await render(
      <PercentageSelector
        isLocked={false}
        loadingPercent={null}
        onSelect={mockOnSelect}
        testIdPrefix="send"
      />,
    );

    ['25%', '50%', '75%', '100%'].forEach((label) => {
      expect(getByLabelText(label).props.accessibilityRole).toBe('button');
    });
    expect(queryByLabelText('send')).toBeNull();
  });
});
