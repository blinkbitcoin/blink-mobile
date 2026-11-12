import { AvatarInitial } from '@app/components/card-screen/avatar-initial';
import { render } from '@testing-library/react-native';
import type React from 'react';
import { Text as RNText, View } from 'react-native';

jest.mock('@rn-vui/themed', () => ({
  Text: (props: React.ComponentProps<typeof RNText>) => <RNText {...props} />,
  useTheme: () => ({
    theme: {
      colors: {
        accent: '#F7931A',
        surfaceInteractive: '#F5F5F5',
      },
    },
  }),
  makeStyles: () => () => ({
    container: {},
    text: {},
  }),
}));

jest.mock('@app/components/atomic/blink-icon', () => ({
  BlinkIcon: ({ name, color }: { name: string; size: number; color: string }) => (
    <View testID={`blink-icon-${name}`} accessibilityHint={color}>
      <RNText>{name}</RNText>
    </View>
  ),
}));

describe('AvatarInitial', () => {
  const defaultProps = {
    name: 'Satoshi Nakamoto',
  };

  describe('rendering', () => {
    it('renders without crashing', async () => {
      const { toJSON } = await render(<AvatarInitial {...defaultProps} />);

      expect(toJSON()).toBeTruthy();
    });

    it('displays the first letter of the name', async () => {
      const { getByText } = await render(<AvatarInitial {...defaultProps} />);

      expect(getByText('S')).toBeTruthy();
    });

    it('displays uppercase initial', async () => {
      const { getByText } = await render(<AvatarInitial name="john doe" />);

      expect(getByText('J')).toBeTruthy();
    });

    it('trims whitespace before extracting initial', async () => {
      const { getByText } = await render(<AvatarInitial name="  Alice Smith" />);

      expect(getByText('A')).toBeTruthy();
    });
  });

  describe('fallback icon', () => {
    it('renders user icon when name is empty', async () => {
      const { getByTestId } = await render(<AvatarInitial name="" />);

      expect(getByTestId('blink-icon-user')).toBeTruthy();
    });

    it('renders user icon when name is only whitespace', async () => {
      const { getByTestId } = await render(<AvatarInitial name="   " />);

      expect(getByTestId('blink-icon-user')).toBeTruthy();
    });

    it('does not render user icon when name is provided', async () => {
      const { queryByTestId } = await render(<AvatarInitial {...defaultProps} />);

      expect(queryByTestId('blink-icon-user')).toBeNull();
    });
  });

  describe('different names', () => {
    it('renders initial for single letter name', async () => {
      const { getByText } = await render(<AvatarInitial name="X" />);

      expect(getByText('X')).toBeTruthy();
    });

    it('renders initial for single word name', async () => {
      const { getByText } = await render(<AvatarInitial name="Bitcoin" />);

      expect(getByText('B')).toBeTruthy();
    });

    it('renders initial for lowercase name', async () => {
      const { getByText } = await render(<AvatarInitial name="nakamoto" />);

      expect(getByText('N')).toBeTruthy();
    });

    it('renders initial for name with special characters', async () => {
      const { getByText } = await render(<AvatarInitial name="María García" />);

      expect(getByText('M')).toBeTruthy();
    });
  });

  describe('custom size', () => {
    it('renders with default size', async () => {
      const { getByText } = await render(<AvatarInitial {...defaultProps} />);

      expect(getByText('S')).toBeTruthy();
    });

    it('renders with custom size', async () => {
      const { getByText } = await render(<AvatarInitial {...defaultProps} size={100} />);

      expect(getByText('S')).toBeTruthy();
    });

    it('renders with small size', async () => {
      const { getByText } = await render(<AvatarInitial {...defaultProps} size={24} />);

      expect(getByText('S')).toBeTruthy();
    });
  });

  describe('accessibility', () => {
    it('has accessibility label with full name', async () => {
      const { getByLabelText } = await render(<AvatarInitial {...defaultProps} />);

      expect(getByLabelText('Initial S for Satoshi Nakamoto')).toBeTruthy();
    });

    it('has User icon accessibility label when name is empty', async () => {
      const { getByLabelText } = await render(<AvatarInitial name="" />);

      expect(getByLabelText('User icon')).toBeTruthy();
    });

    it('is accessible', async () => {
      const { getByLabelText } = await render(<AvatarInitial name="Alice" />);

      const container = getByLabelText('Initial A for Alice');
      expect(container.props.accessible).toBe(true);
    });
  });

  describe('rerender', () => {
    it('updates initial when name changes', async () => {
      const { getByText, rerender } = await render(<AvatarInitial name="Alice" />);

      expect(getByText('A')).toBeTruthy();

      await rerender(<AvatarInitial name="Bob" />);

      expect(getByText('B')).toBeTruthy();
    });

    it('switches from initial to icon when name becomes empty', async () => {
      const { getByText, queryByTestId, getByTestId, rerender } = await render(
        <AvatarInitial name="Alice" />,
      );

      expect(getByText('A')).toBeTruthy();
      expect(queryByTestId('blink-icon-user')).toBeNull();

      await rerender(<AvatarInitial name="" />);

      expect(getByTestId('blink-icon-user')).toBeTruthy();
    });

    it('switches from icon to initial when name is provided', async () => {
      const { getByTestId, queryByTestId, getByText, rerender } = await render(
        <AvatarInitial name="" />,
      );

      expect(getByTestId('blink-icon-user')).toBeTruthy();

      await rerender(<AvatarInitial name="Charlie" />);

      expect(getByText('C')).toBeTruthy();
      expect(queryByTestId('blink-icon-user')).toBeNull();
    });
  });
});
