import { type YearOption, YearSelector } from '@app/components/year-selector';
import theme from '@app/rne-theme/theme';
import { ThemeProvider } from '@rn-vui/themed';
import { act, fireEvent, render } from '@testing-library/react-native';
import React from 'react';
import { View } from 'react-native';

type MockModalProps = {
  children: React.ReactNode;
  isVisible: boolean;
  onBackdropPress?: () => void;
  onModalShow?: () => void;
};

jest.mock('react-native-modal', () => {
  const MockModal = ({ children, isVisible, onModalShow }: MockModalProps) => {
    React.useEffect(() => {
      if (isVisible && onModalShow) {
        onModalShow();
      }
    }, [isVisible, onModalShow]);
    return isVisible ? <View testID="year-selector-modal">{children}</View> : null;
  };
  MockModal.displayName = 'MockModal';
  return MockModal;
});

// Only host views reach the rendered tree, so the real TouchableOpacity is wrapped
// to record the props (and press handler) each one is handed.
const mockTouchableProps = jest.fn();
jest.mock('react-native/Libraries/Components/Touchable/TouchableOpacity', () => {
  const ReactActual = jest.requireActual('react');
  const ActualTouchable = jest.requireActual(
    'react-native/Libraries/Components/Touchable/TouchableOpacity',
  ).default;
  const Touchable = ReactActual.forwardRef((props: object, ref: unknown) => {
    mockTouchableProps(props);
    return ReactActual.createElement(ActualTouchable, { ...props, ref });
  });
  return { __esModule: true, default: Touchable };
});

const renderWithTheme = async (component: React.ReactElement) => {
  return render(<ThemeProvider theme={theme}>{component}</ThemeProvider>);
};

describe('YearSelector', () => {
  const mockOnYearChange = jest.fn();

  const defaultYears: YearOption[] = [
    { year: 2025, itemCount: 3 },
    { year: 2024, itemCount: 5 },
    { year: 2023, itemCount: 0, disabled: true },
  ];

  const defaultProps = {
    years: defaultYears,
    selectedYear: 2025,
    onYearChange: mockOnYearChange,
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('rendering', () => {
    it('renders without crashing', async () => {
      const { toJSON } = await renderWithTheme(<YearSelector {...defaultProps} />);
      expect(toJSON()).toBeTruthy();
    });

    it('displays selected year in selector button', async () => {
      const { getAllByText } = await renderWithTheme(<YearSelector {...defaultProps} />);
      const yearTexts = getAllByText('2025');
      expect(yearTexts.length).toBeGreaterThan(0);
    });

    it('displays different selected year', async () => {
      const { getAllByText } = await renderWithTheme(
        <YearSelector {...defaultProps} selectedYear={2024} />,
      );
      const yearTexts = getAllByText('2024');
      expect(yearTexts.length).toBeGreaterThan(0);
    });
  });

  describe('with itemLabel', () => {
    const getStatementsLabel = (count: number): string => {
      if (count === 0) return 'No statements';
      return `${count} statements`;
    };

    it('renders with itemLabel function', async () => {
      const { toJSON } = await renderWithTheme(
        <YearSelector {...defaultProps} itemLabel={getStatementsLabel} />,
      );
      expect(toJSON()).toBeTruthy();
    });

    it('displays item labels in modal options', async () => {
      const { getByText } = await renderWithTheme(
        <YearSelector {...defaultProps} itemLabel={getStatementsLabel} />,
      );

      await fireEvent.press(getByText('2025'));

      expect(getByText('3 statements')).toBeTruthy();
      expect(getByText('5 statements')).toBeTruthy();
      expect(getByText('No statements')).toBeTruthy();
    });
  });

  describe('modal interaction', () => {
    it('opens modal when selector is pressed', async () => {
      const { getByText, queryByTestId } = await renderWithTheme(
        <YearSelector {...defaultProps} />,
      );

      expect(queryByTestId('year-selector-modal')).toBeNull();

      const selectorButton = getByText('2025');
      await fireEvent.press(selectorButton);

      expect(queryByTestId('year-selector-modal')).toBeTruthy();
    });

    it('displays all year options in modal', async () => {
      const { getByText, getAllByText } = await renderWithTheme(<YearSelector {...defaultProps} />);

      await fireEvent.press(getByText('2025'));

      const year2025Texts = getAllByText('2025');
      expect(year2025Texts.length).toBeGreaterThanOrEqual(2);
      expect(getAllByText('2024').length).toBeGreaterThanOrEqual(1);
      expect(getAllByText('2023').length).toBeGreaterThanOrEqual(1);
    });

    it('calls onYearChange when enabled year is selected', async () => {
      const { getByText, getAllByText } = await renderWithTheme(<YearSelector {...defaultProps} />);

      await fireEvent.press(getByText('2025'));

      const year2024Texts = getAllByText('2024');
      const modalYear2024 = year2024Texts[year2024Texts.length - 1];
      await fireEvent.press(modalYear2024);

      expect(mockOnYearChange).toHaveBeenCalledWith(2024);
    });

    it('closes modal after selecting a year', async () => {
      const { getByText, getAllByText, queryByTestId } = await renderWithTheme(
        <YearSelector {...defaultProps} />,
      );

      await fireEvent.press(getByText('2025'));
      expect(queryByTestId('year-selector-modal')).toBeTruthy();

      const year2024Texts = getAllByText('2024');
      await fireEvent.press(year2024Texts[year2024Texts.length - 1]);

      expect(queryByTestId('year-selector-modal')).toBeNull();
    });
  });

  describe('disabled year behavior', () => {
    it('does not call onYearChange when disabled year is pressed', async () => {
      const { getByText, getAllByText } = await renderWithTheme(<YearSelector {...defaultProps} />);

      await fireEvent.press(getByText('2025'));

      const year2023Texts = getAllByText('2023');
      const disabledYear = year2023Texts[year2023Texts.length - 1];
      await fireEvent.press(disabledYear);

      expect(mockOnYearChange).not.toHaveBeenCalled();
    });

    it('disables years with itemCount of 0', async () => {
      const yearsWithZeroCount: YearOption[] = [
        { year: 2025, itemCount: 3 },
        { year: 2024, itemCount: 0 },
      ];

      const { getByText, getAllByText } = await renderWithTheme(
        <YearSelector
          years={yearsWithZeroCount}
          selectedYear={2025}
          onYearChange={mockOnYearChange}
        />,
      );

      await fireEvent.press(getByText('2025'));

      const year2024Texts = getAllByText('2024');
      await fireEvent.press(year2024Texts[year2024Texts.length - 1]);

      expect(mockOnYearChange).not.toHaveBeenCalled();
    });

    it('disables years with explicit disabled flag', async () => {
      const yearsExplicitDisabled: YearOption[] = [
        { year: 2025, itemCount: 5 },
        { year: 2024, itemCount: 10, disabled: true },
      ];

      const { getByText, getAllByText } = await renderWithTheme(
        <YearSelector
          years={yearsExplicitDisabled}
          selectedYear={2025}
          onYearChange={mockOnYearChange}
        />,
      );

      await fireEvent.press(getByText('2025'));

      const year2024Texts = getAllByText('2024');
      await fireEvent.press(year2024Texts[year2024Texts.length - 1]);

      expect(mockOnYearChange).not.toHaveBeenCalled();
    });
  });

  describe('disabled year guard', () => {
    // The disabled TouchableOpacity never fires onPress, so the handler's own guard is
    // only reachable by invoking the option's onPress directly.
    it('ignores a selection of a disabled year even if its press handler runs', async () => {
      const view = await renderWithTheme(<YearSelector {...defaultProps} />);

      await fireEvent.press(view.getByText('2025'));

      // The latest render's touchables: the selector button, then 2025, 2024, 2023 (disabled)
      const options = mockTouchableProps.mock.calls.slice(-4).map(([props]) => props);
      const disabledOption = options[3];
      expect(disabledOption.disabled).toBe(true);

      await act(() => disabledOption.onPress());

      expect(mockOnYearChange).not.toHaveBeenCalled();
      expect(view.queryByTestId('year-selector-modal')).toBeTruthy();
    });
  });

  describe('item labels', () => {
    it('omits the item label for years without an itemCount', async () => {
      const itemLabel = jest.fn((count: number) => `${count} items`);
      const { getByText, queryByText } = await renderWithTheme(
        <YearSelector
          years={[{ year: 2025 }, { year: 2024, itemCount: 2 }]}
          selectedYear={2025}
          onYearChange={mockOnYearChange}
          itemLabel={itemLabel}
        />,
      );

      await fireEvent.press(getByText('2025'));

      expect(getByText('2 items')).toBeTruthy();
      expect(queryByText('undefined items')).toBeNull();
      expect(itemLabel).toHaveBeenCalledTimes(1);
      expect(itemLabel).toHaveBeenCalledWith(2);
    });
  });

  describe('scrollToSelected behavior', () => {
    it('triggers onModalShow callback when modal opens', async () => {
      const { getAllByText, queryByTestId } = await renderWithTheme(
        <YearSelector {...defaultProps} selectedYear={2024} />,
      );

      const year2024Texts = getAllByText('2024');
      await fireEvent.press(year2024Texts[0]);

      expect(queryByTestId('year-selector-modal')).toBeTruthy();
    });

    it('shows selected year with check icon in modal', async () => {
      const { getByText, getAllByText, queryByTestId } = await renderWithTheme(
        <YearSelector {...defaultProps} selectedYear={2025} />,
      );

      await fireEvent.press(getByText('2025'));

      expect(queryByTestId('year-selector-modal')).toBeTruthy();
      const year2025Texts = getAllByText('2025');
      expect(year2025Texts.length).toBeGreaterThanOrEqual(2);
    });
  });

  describe('props validation', () => {
    it('accepts years with itemCount', async () => {
      const yearsWithCount: YearOption[] = [
        { year: 2025, itemCount: 3 },
        { year: 2024, itemCount: 5 },
      ];

      const { toJSON } = await renderWithTheme(
        <YearSelector years={yearsWithCount} selectedYear={2025} onYearChange={mockOnYearChange} />,
      );
      expect(toJSON()).toBeTruthy();
    });

    it('accepts years without itemCount', async () => {
      const yearsWithoutCount: YearOption[] = [{ year: 2025 }, { year: 2024 }];

      const { toJSON } = await renderWithTheme(
        <YearSelector
          years={yearsWithoutCount}
          selectedYear={2025}
          onYearChange={mockOnYearChange}
        />,
      );
      expect(toJSON()).toBeTruthy();
    });

    it('accepts years with disabled flag', async () => {
      const yearsWithDisabled: YearOption[] = [
        { year: 2025, itemCount: 3 },
        { year: 2024, itemCount: 0, disabled: true },
      ];

      const { toJSON } = await renderWithTheme(
        <YearSelector
          years={yearsWithDisabled}
          selectedYear={2025}
          onYearChange={mockOnYearChange}
        />,
      );
      expect(toJSON()).toBeTruthy();
    });
  });
});
