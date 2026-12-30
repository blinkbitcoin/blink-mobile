import { DropdownComponent } from '@app/components/card-screen/dropdown';
import { fireEvent, render } from '@testing-library/react-native';
import React from 'react';
import { Text as RNText, StyleSheet } from 'react-native';

jest.mock('@rn-vui/themed', () => ({
  Text: (props: React.ComponentProps<typeof RNText>) => <RNText {...props} />,
  useTheme: () => ({
    theme: {
      colors: {
        accent: '#3B82F6',
        textSecondary: '#999999',
        textDisabled: '#CCCCCC',
        textMuted: '#AAAAAA',
        neutral: '#E0E0E0',
        surfaceInteractive: '#F5F5F5',
      },
    },
  }),
  makeStyles:
    (factory: (theme: { colors: Record<string, string> }) => Record<string, object>) => () =>
      factory({
        colors: {
          accent: '#3B82F6',
          textSecondary: '#999999',
          textDisabled: '#CCCCCC',
          textMuted: '#AAAAAA',
          neutral: '#E0E0E0',
          surfaceInteractive: '#F5F5F5',
        },
      }),
}));

jest.mock('react-native-vector-icons/Ionicons', () => {
  const { View: MockView } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    __esModule: true,
    default: ({ name }: { name: string; size: number; color: string }) => (
      <MockView testID={`icon-${name}`} />
    ),
  };
});

jest.mock('@app/components/atomic/blink-icon', () => {
  const { View: MockView } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    BlinkIcon: ({ name }: { name: string; size: number; color: string }) => (
      <MockView testID={`blink-icon-${name}`} />
    ),
  };
});

function MockModal({
  children,
  isVisible,
  onModalHide,
  onBackdropPress,
  onBackButtonPress,
}: {
  children: React.ReactNode;
  isVisible: boolean;
  onModalHide?: () => void;
  onBackdropPress?: () => void;
  onBackButtonPress?: () => void;
}) {
  const { View: MockView, Pressable: MockPressable } =
    jest.requireActual<typeof import('react-native')>('react-native');
  React.useEffect(() => {
    if (!isVisible && onModalHide) onModalHide();
  }, [isVisible, onModalHide]);
  return isVisible ? (
    <MockView testID="modal">
      <MockPressable testID="modal-backdrop" onPress={onBackdropPress} />
      <MockPressable testID="modal-back-button" onPress={onBackButtonPress} />
      {children}
    </MockView>
  ) : null;
}

jest.mock('react-native-modal', () => ({
  __esModule: true,
  default: MockModal,
}));

type Node = { props: { style?: unknown }; parent: Node | null };

// Walks up from an option label to the row container (the one with the row radius)
const optionRowStyle = (label: Node) => {
  let node: Node | null = label;
  while (node) {
    const style = StyleSheet.flatten(node.props.style as object) as
      | { borderRadius?: number }
      | undefined;
    if (style?.borderRadius === 12) return style;
    node = node.parent;
  }
  return undefined;
};

describe('DropdownComponent', () => {
  const mockOnValueChange = jest.fn();

  const options = [
    { value: 'us', label: 'United States' },
    { value: 'ca', label: 'Canada' },
    { value: 'mx', label: 'Mexico' },
  ];

  const optionsWithDescriptions = [
    { value: 'standard', label: 'Standard', description: '5-7 business days' },
    { value: 'express', label: 'Express', description: '2-3 business days' },
  ];

  const defaultProps = {
    options,
    testID: 'dropdown',
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('rendering', () => {
    it('renders without crashing', async () => {
      const { toJSON } = await render(<DropdownComponent {...defaultProps} />);

      expect(toJSON()).toBeTruthy();
    });

    it('displays placeholder when no selectedValue', async () => {
      const { getByText } = await render(
        <DropdownComponent {...defaultProps} placeholder="Select a country" />,
      );

      expect(getByText('Select a country')).toBeTruthy();
    });

    it('displays selected option label', async () => {
      const { getByText } = await render(
        <DropdownComponent {...defaultProps} selectedValue="ca" />,
      );

      expect(getByText('Canada')).toBeTruthy();
    });

    it("draws the design's caret to open the list", async () => {
      const { getByTestId, queryByTestId } = await render(<DropdownComponent {...defaultProps} />);

      expect(getByTestId('blink-icon-caret-down')).toBeTruthy();
      expect(queryByTestId('icon-chevron-down')).toBeNull();
    });
  });

  describe('modal interaction', () => {
    it('opens modal on press and shows options', async () => {
      const { getByTestId, getByText } = await render(
        <DropdownComponent {...defaultProps} placeholder="Select a country" />,
      );

      await fireEvent.press(getByTestId('dropdown'));

      expect(getByTestId('modal')).toBeTruthy();
      expect(getByText('United States')).toBeTruthy();
      expect(getByText('Canada')).toBeTruthy();
      expect(getByText('Mexico')).toBeTruthy();
    });

    it('calls onValueChange when option selected', async () => {
      const { getByTestId, getByText } = await render(
        <DropdownComponent
          {...defaultProps}
          placeholder="Select a country"
          onValueChange={mockOnValueChange}
        />,
      );

      await fireEvent.press(getByTestId('dropdown'));
      await fireEvent.press(getByText('Canada'));

      expect(mockOnValueChange).toHaveBeenCalledWith('ca');
    });
  });

  describe('accessibility', () => {
    it('announces the row as the control it is, and whether the list is open', async () => {
      // Without the role the row is read as the answer it currently shows,
      // with nothing to say it can be changed.
      const { getByTestId } = await render(
        <DropdownComponent {...defaultProps} placeholder="Select a country" />,
      );

      expect(getByTestId('dropdown').props.accessibilityRole).toBe('button');
      expect(getByTestId('dropdown').props.accessibilityState).toMatchObject({
        expanded: false,
      });

      await fireEvent.press(getByTestId('dropdown'));

      expect(getByTestId('dropdown').props.accessibilityState).toMatchObject({
        expanded: true,
      });
    });

    it('says so when there is nothing to open', async () => {
      const { getByTestId } = await render(<DropdownComponent {...defaultProps} disabled={true} />);

      expect(getByTestId('dropdown').props.accessibilityState).toMatchObject({
        disabled: true,
      });
    });
  });

  describe('disabled state', () => {
    it('disables interaction when disabled', async () => {
      const { getByTestId, queryByTestId } = await render(
        <DropdownComponent {...defaultProps} disabled={true} onValueChange={mockOnValueChange} />,
      );

      await fireEvent.press(getByTestId('dropdown'));

      expect(queryByTestId('modal')).toBeNull();
    });

    it('disables interaction when loading', async () => {
      const { getByTestId, queryByTestId } = await render(
        <DropdownComponent {...defaultProps} loading={true} onValueChange={mockOnValueChange} />,
      );

      await fireEvent.press(getByTestId('dropdown'));

      expect(queryByTestId('modal')).toBeNull();
    });
  });

  describe('option descriptions', () => {
    it('shows option descriptions when provided', async () => {
      const { getByTestId, getByText } = await render(
        <DropdownComponent
          options={optionsWithDescriptions}
          testID="dropdown"
          placeholder="Select shipping"
        />,
      );

      await fireEvent.press(getByTestId('dropdown'));

      expect(getByText('Standard')).toBeTruthy();
      expect(getByText('5-7 business days')).toBeTruthy();
      expect(getByText('Express')).toBeTruthy();
      expect(getByText('2-3 business days')).toBeTruthy();
    });
  });

  describe('selected option', () => {
    it("shows the selected option's description under its label in the field", async () => {
      const { getByText, queryByTestId } = await render(
        <DropdownComponent
          options={optionsWithDescriptions}
          selectedValue="express"
          testID="dropdown"
        />,
      );

      expect(getByText('Express')).toBeTruthy();
      expect(getByText('2-3 business days')).toBeTruthy();
      expect(queryByTestId('modal')).toBeNull();
    });

    it('styles the field text as a placeholder only while nothing is selected', async () => {
      const { getByText, rerender } = await render(
        <DropdownComponent {...defaultProps} placeholder="Select a country" />,
      );

      expect(StyleSheet.flatten(getByText('Select a country').props.style)).toEqual({
        color: '#AAAAAA',
      });

      await rerender(<DropdownComponent {...defaultProps} selectedValue="mx" />);

      expect(StyleSheet.flatten(getByText('Mexico').props.style)).toEqual({});
    });

    it('falls back to the placeholder when the selected value matches no option', async () => {
      const { getByText } = await render(
        <DropdownComponent {...defaultProps} selectedValue="zz" placeholder="Select a country" />,
      );

      expect(getByText('Select a country')).toBeTruthy();
    });

    it('marks only the selected option with a checkmark and highlight', async () => {
      const { getByTestId, getAllByTestId, getAllByText } = await render(
        <DropdownComponent {...defaultProps} selectedValue="ca" />,
      );

      await fireEvent.press(getByTestId('dropdown'));

      expect(getAllByTestId('icon-checkmark')).toHaveLength(1);
      // The field and the open list both show "Canada"; the last one is the option row
      const canadaRows = getAllByText('Canada');
      expect(optionRowStyle(canadaRows[canadaRows.length - 1])).toMatchObject({
        backgroundColor: '#E0E0E0',
      });
      expect(optionRowStyle(getAllByText('Mexico')[0])).toMatchObject({
        backgroundColor: '#F5F5F5',
      });
    });
  });

  describe('closing without a choice', () => {
    it('closes on backdrop press without reporting a value', async () => {
      const { getByTestId, queryByTestId } = await render(
        <DropdownComponent {...defaultProps} onValueChange={mockOnValueChange} />,
      );

      await fireEvent.press(getByTestId('dropdown'));
      await fireEvent.press(getByTestId('modal-backdrop'));

      expect(queryByTestId('modal')).toBeNull();
      expect(mockOnValueChange).not.toHaveBeenCalled();
    });

    it('closes on the hardware back button without reporting a value', async () => {
      const { getByTestId, queryByTestId } = await render(
        <DropdownComponent {...defaultProps} onValueChange={mockOnValueChange} />,
      );

      await fireEvent.press(getByTestId('dropdown'));
      await fireEvent.press(getByTestId('modal-back-button'));

      expect(queryByTestId('modal')).toBeNull();
      expect(mockOnValueChange).not.toHaveBeenCalled();
    });

    it('closes after a selection even without an onValueChange handler', async () => {
      const { getByTestId, getByText, queryByTestId } = await render(
        <DropdownComponent {...defaultProps} />,
      );

      await fireEvent.press(getByTestId('dropdown'));
      await fireEvent.press(getByText('Mexico'));

      expect(queryByTestId('modal')).toBeNull();
    });

    it('reports a value only once, after the modal has hidden', async () => {
      const { getByTestId, getByText } = await render(
        <DropdownComponent {...defaultProps} onValueChange={mockOnValueChange} />,
      );

      await fireEvent.press(getByTestId('dropdown'));
      await fireEvent.press(getByText('Mexico'));
      await fireEvent.press(getByTestId('dropdown'));
      await fireEvent.press(getByTestId('modal-backdrop'));

      expect(mockOnValueChange).toHaveBeenCalledTimes(1);
      expect(mockOnValueChange).toHaveBeenCalledWith('mx');
    });
  });

  describe('disabled styling', () => {
    it('dims the field to half opacity while loading', async () => {
      const { getByTestId } = await render(<DropdownComponent {...defaultProps} loading />);

      const field = getByTestId('dropdown').children[0] as unknown as {
        props: { style: object };
      };
      expect(StyleSheet.flatten(field.props.style)).toMatchObject({ opacity: 0.5 });
    });
  });
});
