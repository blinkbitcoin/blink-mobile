import { SwitchRow } from '@app/components/card-screen';
import TypesafeI18n from '@app/i18n/i18n-react';
import theme from '@app/rne-theme/theme';
import { ThemeProvider } from '@rn-vui/themed';
import { fireEvent, render } from '@testing-library/react-native';
import type React from 'react';

jest.mock('react-native-reanimated', () => {
  const RNView = jest.requireActual<typeof import('react-native')>('react-native').View;
  return {
    __esModule: true,
    default: {
      View: RNView,
      createAnimatedComponent: (component: React.ComponentType) => component,
    },
    useSharedValue: (initial: number) => ({ value: initial }),
    useAnimatedStyle: () => ({}),
    withTiming: (value: number) => value,
    interpolateColor: () => 'transparent',
  };
});

const renderWithTheme = async (component: React.ReactElement) => {
  return render(
    <ThemeProvider theme={theme}>
      <TypesafeI18n locale="en">{component}</TypesafeI18n>
    </ThemeProvider>,
  );
};

describe('SwitchRow', () => {
  const mockOnValueChange = jest.fn();

  const defaultProps = {
    title: 'E-commerce',
    description: 'Online purchases',
    value: true,
    onValueChange: mockOnValueChange,
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('badge', () => {
    it('shows the badge beside the switch', async () => {
      const { getByText } = await renderWithTheme(
        <SwitchRow {...defaultProps} badge="Coming soon!" disabled />,
      );

      expect(getByText('Coming soon!')).toBeTruthy();
    });

    it('shows no badge unless given one', async () => {
      const { queryByText } = await renderWithTheme(<SwitchRow {...defaultProps} />);

      expect(queryByText('Coming soon!')).toBeNull();
    });

    it('shows no badge for an empty one', async () => {
      const { toJSON } = await renderWithTheme(<SwitchRow {...defaultProps} badge="" />);

      expect(JSON.stringify(toJSON())).not.toContain('"borderRadius":12');
    });
  });

  it('gives a screen reader its title once, on the switch', async () => {
    const { getByText, getByLabelText, queryByText } = await renderWithTheme(
      <SwitchRow {...defaultProps} />,
    );

    expect(getByLabelText('E-commerce').props.accessibilityRole).toBe('switch');
    expect(queryByText('E-commerce')).toBeNull();
    expect(getByText('E-commerce', { includeHiddenElements: true })).toBeTruthy();
    expect(getByText('Online purchases')).toBeTruthy();
  });

  describe('rendering', () => {
    it('pads 14 above and below, as the design system row does', async () => {
      const { toJSON } = await renderWithTheme(<SwitchRow {...defaultProps} />);

      expect(JSON.stringify(toJSON())).toContain('"paddingVertical":14');
    });

    it('renders without crashing', async () => {
      const { toJSON } = await renderWithTheme(<SwitchRow {...defaultProps} />);
      expect(toJSON()).toBeTruthy();
    });

    it('displays title correctly', async () => {
      const { getByText } = await renderWithTheme(<SwitchRow {...defaultProps} />);
      expect(getByText('E-commerce', { includeHiddenElements: true })).toBeTruthy();
    });

    it('displays description correctly', async () => {
      const { getByText } = await renderWithTheme(<SwitchRow {...defaultProps} />);
      expect(getByText('Online purchases')).toBeTruthy();
    });

    it('renders with value true', async () => {
      const { toJSON } = await renderWithTheme(<SwitchRow {...defaultProps} value={true} />);
      expect(toJSON()).toBeTruthy();
    });

    it('renders with value false', async () => {
      const { toJSON } = await renderWithTheme(<SwitchRow {...defaultProps} value={false} />);
      expect(toJSON()).toBeTruthy();
    });
  });

  describe('interaction', () => {
    it('calls onValueChange when switch is toggled', async () => {
      const { getByRole } = await renderWithTheme(<SwitchRow {...defaultProps} />);

      const switchElement = getByRole('switch');
      await fireEvent(switchElement, 'pressIn');

      expect(mockOnValueChange).toHaveBeenCalled();
    });

    it('ignores presses and reports itself disabled while disabled', async () => {
      const { getByRole } = await renderWithTheme(<SwitchRow {...defaultProps} disabled />);

      const switchElement = getByRole('switch');
      await fireEvent(switchElement, 'pressIn');

      expect(mockOnValueChange).not.toHaveBeenCalled();
      expect(switchElement.props.accessibilityState.disabled).toBe(true);
    });
  });

  describe('optional props', () => {
    it('renders with only title', async () => {
      const { getByText } = await renderWithTheme(<SwitchRow title="Toggle" />);
      expect(getByText('Toggle', { includeHiddenElements: true })).toBeTruthy();
    });

    it('defaults value to false', async () => {
      const { getByRole } = await renderWithTheme(<SwitchRow title="Toggle" />);
      const switchElement = getByRole('switch');
      expect(switchElement.props.accessibilityState.checked).toBe(false);
    });

    it('renders without description', async () => {
      const { getByText, queryByText } = await renderWithTheme(<SwitchRow title="Toggle" />);
      expect(getByText('Toggle', { includeHiddenElements: true })).toBeTruthy();
      expect(queryByText('Online purchases')).toBeNull();
    });

    it('handles toggle without onValueChange prop', async () => {
      const { getByRole } = await renderWithTheme(<SwitchRow title="Toggle" />);
      const switchElement = getByRole('switch');
      await fireEvent(switchElement, 'pressIn');
    });
  });
});
