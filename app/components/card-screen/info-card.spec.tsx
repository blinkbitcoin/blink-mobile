import { InfoCard } from '@app/components/card-screen/info-card';
import { render } from '@testing-library/react-native';
import type React from 'react';
import { Text, View } from 'react-native';

jest.mock('@rn-vui/themed', () => ({
  Text: (props: React.ComponentProps<typeof Text>) => <Text {...props} />,
  useTheme: () => ({
    theme: {
      colors: {
        warning: '#FFA726',
        textMuted: '#666666',
        surfaceInteractive: '#F5F5F5',
      },
    },
  }),
  makeStyles: () => () => ({
    container: {},
    header: {},
    title: {},
    description: {},
  }),
}));

jest.mock('@app/components/atomic/blink-icon', () => ({
  BlinkIcon: ({ name, color }: { name: string; size: number; color: string }) => (
    <View testID={`blink-icon-${name}`}>
      <Text>{name}</Text>
      <Text testID={`blink-icon-${name}-color`}>{color}</Text>
    </View>
  ),
}));

describe('InfoCard', () => {
  const defaultProps = {
    title: 'Keep your details safe',
    description:
      'Never share your card details with anyone. Blink will never ask for your card information via email or phone.',
  };

  describe('rendering', () => {
    it('renders without crashing', async () => {
      const { toJSON } = await render(<InfoCard {...defaultProps} />);

      expect(toJSON()).toBeTruthy();
    });

    it('displays the title', async () => {
      const { getByText } = await render(<InfoCard {...defaultProps} />);

      expect(getByText('Keep your details safe')).toBeTruthy();
    });

    it('displays the description', async () => {
      const { getByText } = await render(<InfoCard {...defaultProps} />);

      expect(
        getByText(
          'Never share your card details with anyone. Blink will never ask for your card information via email or phone.',
        ),
      ).toBeTruthy();
    });

    it('renders the default warning icon', async () => {
      const { getByTestId } = await render(<InfoCard {...defaultProps} />);

      expect(getByTestId('blink-icon-warning')).toBeTruthy();
    });
  });

  describe('custom icon', () => {
    it('renders with custom icon', async () => {
      const { getByTestId } = await render(<InfoCard {...defaultProps} icon="info" />);

      expect(getByTestId('blink-icon-info')).toBeTruthy();
    });

    it('renders with question icon', async () => {
      const { getByTestId } = await render(<InfoCard {...defaultProps} icon="question" />);

      expect(getByTestId('blink-icon-question')).toBeTruthy();
    });

    it('uses default warning icon when not specified', async () => {
      const { getByTestId, queryByTestId } = await render(<InfoCard {...defaultProps} />);

      expect(getByTestId('blink-icon-warning')).toBeTruthy();
      expect(queryByTestId('blink-icon-info')).toBeNull();
    });
  });

  describe('different content', () => {
    it('renders with transaction help content', async () => {
      const { getByText } = await render(
        <InfoCard
          title="Need help with this transaction?"
          description="If something doesn't look right, please contact our support team for assistance."
        />,
      );

      expect(getByText('Need help with this transaction?')).toBeTruthy();
      expect(
        getByText(
          "If something doesn't look right, please contact our support team for assistance.",
        ),
      ).toBeTruthy();
    });

    it('renders with short title', async () => {
      const { getByText } = await render(<InfoCard title="Warning" description="Be careful." />);

      expect(getByText('Warning')).toBeTruthy();
    });

    it('renders with long description', async () => {
      const longDescription =
        'This is a very long description that contains multiple sentences. It should still render correctly without any issues. The component should handle text of any reasonable length.';

      const { getByText } = await render(<InfoCard title="Notice" description={longDescription} />);

      expect(getByText(longDescription)).toBeTruthy();
    });
  });

  describe('icon color', () => {
    it('renders icon with warning color', async () => {
      const { getByTestId } = await render(<InfoCard {...defaultProps} />);

      expect(getByTestId('blink-icon-warning-color').props.children).toBe('#FFA726');
    });
  });

  describe('content variations', () => {
    it('renders card details warning', async () => {
      const { getByText } = await render(
        <InfoCard
          title="Keep your details safe"
          description="Never share your card details with anyone."
        />,
      );

      expect(getByText('Keep your details safe')).toBeTruthy();
      expect(getByText('Never share your card details with anyone.')).toBeTruthy();
    });

    it('renders transaction help warning', async () => {
      const { getByText } = await render(
        <InfoCard
          title="Need help with this transaction?"
          description="Contact support if something looks wrong."
        />,
      );

      expect(getByText('Need help with this transaction?')).toBeTruthy();
    });
  });

  describe('customDescription', () => {
    it('renders custom description instead of plain text', async () => {
      const { getByText } = await render(
        <InfoCard
          title="Transaction help"
          customDescription={
            <Text>
              Contact our <Text>support team</Text> immediately.
            </Text>
          }
        />,
      );

      expect(getByText('Transaction help')).toBeTruthy();
    });

    it('does not render description when customDescription is provided', async () => {
      const { queryByText } = await render(
        <InfoCard title="Help" customDescription={<Text>Custom content</Text>} />,
      );

      expect(queryByText('Custom content')).toBeTruthy();
    });
  });

  describe('rerender', () => {
    it('updates content when props change', async () => {
      const { getByText, rerender } = await render(<InfoCard {...defaultProps} />);

      expect(getByText('Keep your details safe')).toBeTruthy();

      await rerender(<InfoCard title="New title" description="New description" />);

      expect(getByText('New title')).toBeTruthy();
      expect(getByText('New description')).toBeTruthy();
    });

    it('updates icon when prop changes', async () => {
      const { getByTestId, queryByTestId, rerender } = await render(<InfoCard {...defaultProps} />);

      expect(getByTestId('blink-icon-warning')).toBeTruthy();

      await rerender(<InfoCard {...defaultProps} icon="info" />);

      expect(getByTestId('blink-icon-info')).toBeTruthy();
      expect(queryByTestId('blink-icon-warning')).toBeNull();
    });
  });

  describe('bullet items', () => {
    it('renders without bullet items by default', async () => {
      const { queryByText } = await render(<InfoCard {...defaultProps} />);

      expect(queryByText('•')).toBeNull();
    });

    it('renders bullet items when provided', async () => {
      const bulletItems = [
        'Cards cannot be delivered to P.O. boxes',
        'Signature may be required upon delivery',
      ];

      const { getByText } = await render(<InfoCard {...defaultProps} bulletItems={bulletItems} />);

      expect(getByText('Cards cannot be delivered to P.O. boxes')).toBeTruthy();
      expect(getByText('Signature may be required upon delivery')).toBeTruthy();
    });

    it('renders single bullet item', async () => {
      const bulletItems = ['Single bullet point'];

      const { getByText } = await render(<InfoCard {...defaultProps} bulletItems={bulletItems} />);

      expect(getByText('Single bullet point')).toBeTruthy();
    });

    it('renders multiple bullet items', async () => {
      const bulletItems = ['First item', 'Second item', 'Third item'];

      const { getByText } = await render(<InfoCard {...defaultProps} bulletItems={bulletItems} />);

      expect(getByText('First item')).toBeTruthy();
      expect(getByText('Second item')).toBeTruthy();
      expect(getByText('Third item')).toBeTruthy();
    });

    it('renders empty bullet items array without error', async () => {
      const { toJSON } = await render(<InfoCard {...defaultProps} bulletItems={[]} />);

      expect(toJSON()).toBeTruthy();
    });

    it('renders bullet items with long text', async () => {
      const bulletItems = [
        'This is a very long bullet point that should wrap correctly and still be fully visible to the user',
      ];

      const { getByText } = await render(<InfoCard {...defaultProps} bulletItems={bulletItems} />);

      expect(
        getByText(
          'This is a very long bullet point that should wrap correctly and still be fully visible to the user',
        ),
      ).toBeTruthy();
    });

    it('renders bullet items alongside description', async () => {
      const bulletItems = ['Bullet item one', 'Bullet item two'];

      const { getByText } = await render(<InfoCard {...defaultProps} bulletItems={bulletItems} />);

      expect(getByText(defaultProps.description)).toBeTruthy();
      expect(getByText('Bullet item one')).toBeTruthy();
      expect(getByText('Bullet item two')).toBeTruthy();
    });
  });
});
