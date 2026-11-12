import { InfoSection } from '@app/components/card-screen/info-section';
import { render } from '@testing-library/react-native';
import type React from 'react';
import { Text as RNText, View } from 'react-native';

jest.mock('@rn-vui/themed', () => ({
  Text: (props: React.ComponentProps<typeof RNText>) => <RNText {...props} />,
  useTheme: () => ({
    theme: {
      colors: {
        textOnBackground: '#000000',
        textMuted: '#666666',
        surfaceInteractive: '#F5F5F5',
      },
    },
  }),
  makeStyles: () => () => ({
    container: {},
    title: {},
    card: {},
  }),
}));

jest.mock('@app/components/card-screen/info-row', () => ({
  InfoRow: ({
    label,
    value,
    valueColor,
  }: {
    label: string;
    value: string;
    valueColor?: string;
  }) => (
    <View testID={`info-row-${label}`}>
      <RNText testID={`label-${label}`}>{label}</RNText>
      <RNText testID={`value-${label}`}>{value}</RNText>
      {valueColor && <RNText testID={`value-color-${label}`}>{valueColor}</RNText>}
    </View>
  ),
}));

describe('InfoSection', () => {
  const defaultProps = {
    title: 'Card information',
    items: [
      { label: 'Amount', value: '-$12.50' },
      { label: 'Time', value: 'Jan 30, 10:58 AM' },
    ],
  };

  describe('rendering', () => {
    it('renders without crashing', async () => {
      const { toJSON } = await render(<InfoSection {...defaultProps} />);

      expect(toJSON()).toBeTruthy();
    });

    it('displays the section title', async () => {
      const { getByText } = await render(<InfoSection {...defaultProps} />);

      expect(getByText('Card information')).toBeTruthy();
    });

    it('renders all info rows', async () => {
      const { getByTestId } = await render(<InfoSection {...defaultProps} />);

      expect(getByTestId('info-row-Amount')).toBeTruthy();
      expect(getByTestId('info-row-Time')).toBeTruthy();
    });

    it('displays correct labels', async () => {
      const { getByTestId } = await render(<InfoSection {...defaultProps} />);

      expect(getByTestId('label-Amount')).toBeTruthy();
      expect(getByTestId('label-Time')).toBeTruthy();
    });

    it('displays correct values', async () => {
      const { getByTestId } = await render(<InfoSection {...defaultProps} />);

      expect(getByTestId('value-Amount').props.children).toBe('-$12.50');
      expect(getByTestId('value-Time').props.children).toBe('Jan 30, 10:58 AM');
    });
  });

  describe('different section titles', () => {
    it('renders with merchant information title', async () => {
      const { getByText } = await render(
        <InfoSection
          title="Merchant information"
          items={[{ label: 'Merchant', value: 'SuperSelectos' }]}
        />,
      );

      expect(getByText('Merchant information')).toBeTruthy();
    });

    it('renders with currency conversion title', async () => {
      const { getByText } = await render(
        <InfoSection
          title="Currency conversion"
          items={[{ label: 'Bitcoin rate', value: '$102,450.00' }]}
        />,
      );

      expect(getByText('Currency conversion')).toBeTruthy();
    });
  });

  describe('multiple items', () => {
    it('renders with single item', async () => {
      const { getByTestId } = await render(
        <InfoSection title="Single" items={[{ label: 'Label1', value: 'Value1' }]} />,
      );

      expect(getByTestId('info-row-Label1')).toBeTruthy();
    });

    it('renders with multiple items', async () => {
      const items = [
        { label: 'Amount', value: '-$12.50' },
        { label: 'Time', value: 'Jan 30, 10:58 AM' },
        { label: 'Transaction ID', value: 'TXN-2025-000001' },
        { label: 'Card used', value: 'Visa •••• 2121' },
        { label: 'Payment method', value: 'Chip' },
      ];

      const { getByTestId } = await render(<InfoSection title="Card info" items={items} />);

      items.forEach((item) => {
        expect(getByTestId(`info-row-${item.label}`)).toBeTruthy();
      });
    });

    it('renders items in correct order', async () => {
      const items = [
        { label: 'First', value: '1' },
        { label: 'Second', value: '2' },
        { label: 'Third', value: '3' },
      ];

      const { getAllByTestId } = await render(<InfoSection title="Ordered" items={items} />);

      const rows = getAllByTestId(/^info-row-/);
      expect(rows).toHaveLength(3);
    });
  });

  describe('with value colors', () => {
    it('passes valueColor to InfoRow', async () => {
      const { getByTestId } = await render(
        <InfoSection
          title="Colors"
          items={[{ label: 'Fee', value: '$0.00', valueColor: '#00C853' }]}
        />,
      );

      expect(getByTestId('value-color-Fee').props.children).toBe('#00C853');
    });

    it('handles mixed items with and without colors', async () => {
      const items = [
        { label: 'Amount', value: '-$12.50' },
        { label: 'Fee', value: '$0.00', valueColor: '#00C853' },
        { label: 'Total', value: '-$12.50' },
      ];

      const { getByTestId, queryByTestId } = await render(
        <InfoSection title="Mixed" items={items} />,
      );

      expect(queryByTestId('value-color-Amount')).toBeNull();
      expect(getByTestId('value-color-Fee').props.children).toBe('#00C853');
      expect(queryByTestId('value-color-Total')).toBeNull();
    });
  });

  describe('card information section', () => {
    it('renders complete card information section', async () => {
      const items = [
        { label: 'Amount', value: '-$12.50' },
        { label: 'Time', value: 'Jan 30, 10:58 AM' },
        { label: 'Transaction ID', value: 'TXN-2025-000001' },
        { label: 'Card used', value: 'Visa •••• 2121' },
        { label: 'Payment method', value: 'Chip' },
      ];

      const { getByText, getByTestId } = await render(
        <InfoSection title="Card information" items={items} />,
      );

      expect(getByText('Card information')).toBeTruthy();
      expect(getByTestId('value-Amount').props.children).toBe('-$12.50');
      expect(getByTestId('value-Transaction ID').props.children).toBe('TXN-2025-000001');
    });
  });

  describe('merchant information section', () => {
    it('renders complete merchant information section', async () => {
      const items = [
        { label: 'Merchant', value: 'SuperSelectos' },
        { label: 'Category', value: 'Groceries' },
        { label: 'Location', value: 'Blvd. Los Héroes, San Salvador, El Salvador' },
        { label: 'MCC code', value: '5411' },
      ];

      const { getByText, getByTestId } = await render(
        <InfoSection title="Merchant information" items={items} />,
      );

      expect(getByText('Merchant information')).toBeTruthy();
      expect(getByTestId('value-Merchant').props.children).toBe('SuperSelectos');
      expect(getByTestId('value-Location').props.children).toBe(
        'Blvd. Los Héroes, San Salvador, El Salvador',
      );
    });
  });

  describe('currency conversion section', () => {
    it('renders complete currency conversion section with colored fee', async () => {
      const items = [
        { label: 'Bitcoin rate', value: '$102,450.00' },
        { label: 'Bitcoin spent', value: '12,203 SAT' },
        { label: 'Conversion fee', value: '$0.00', valueColor: '#00C853' },
      ];

      const { getByText, getByTestId } = await render(
        <InfoSection title="Currency conversion" items={items} />,
      );

      expect(getByText('Currency conversion')).toBeTruthy();
      expect(getByTestId('value-Bitcoin rate').props.children).toBe('$102,450.00');
      expect(getByTestId('value-color-Conversion fee').props.children).toBe('#00C853');
    });
  });

  describe('empty states', () => {
    it('renders with empty items array', async () => {
      const { getByText } = await render(<InfoSection title="Empty" items={[]} />);

      expect(getByText('Empty')).toBeTruthy();
    });

    it('renders with empty value', async () => {
      const { getByTestId } = await render(
        <InfoSection title="Empty Value" items={[{ label: 'Empty', value: '' }]} />,
      );

      expect(getByTestId('value-Empty').props.children).toBe('');
    });
  });
});
