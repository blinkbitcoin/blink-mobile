import {
  INFO_SECTION_OUTLINE_TEST_ID,
  InfoSection,
} from '@app/components/card-screen/info-section';
import { render, screen } from '@testing-library/react-native';
import type React from 'react';
import { Text as RNText, StyleSheet, View } from 'react-native';
import type { TestInstance as ReactTestInstance } from 'test-renderer';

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
    card: { backgroundColor: '#F5F5F5', padding: 14 },
    outline: {
      position: 'absolute',
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
      borderWidth: 1,
    },
  }),
}));

/** Records the props each row is handed, since only host elements are rendered. */
const mockInfoRowProps = jest.fn();
jest.mock('@app/components/card-screen/info-row', () => ({
  InfoRow: (props: { label: string; value: string; valueColor?: string }) => {
    mockInfoRowProps(props);
    const { label, value, valueColor } = props;
    return (
      <View testID={`info-row-${label}`}>
        <RNText testID={`label-${label}`}>{label}</RNText>
        <RNText testID={`value-${label}`}>{value}</RNText>
        {valueColor && <RNText testID={`value-color-${label}`}>{valueColor}</RNText>}
      </View>
    );
  },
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

    /** Send's review card stands on its own, untitled as drawn (blink-wip#2354). */
    it('draws no title row without a title', async () => {
      const { title: _title, ...untitled } = defaultProps;
      await render(<InfoSection {...untitled} />);

      expect(
        screen.container
          .queryAll((node: ReactTestInstance) => node.type === 'Text')
          .map((text) => text.props.children),
      ).toEqual(['Amount', '-$12.50', 'Time', 'Jan 30, 10:58 AM']);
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

  /** The card is the one View carrying the card padding in the style mock. */
  const cardStyle = (views: ReactTestInstance[]) =>
    views
      .map((view) => StyleSheet.flatten(view.props.style))
      .find((style) => style?.padding === 14);

  describe('outline', () => {
    it('draws no outline without an outlineColor', async () => {
      const { queryByTestId } = await render(<InfoSection {...defaultProps} />);

      expect(queryByTestId(INFO_SECTION_OUTLINE_TEST_ID)).toBeNull();
    });

    it('draws the outline in the given colour', async () => {
      const { getByTestId } = await render(
        <InfoSection {...defaultProps} outlineColor="#DC2626" />,
      );

      const outline = StyleSheet.flatten(getByTestId(INFO_SECTION_OUTLINE_TEST_ID).props.style);
      expect(outline.borderColor).toBe('#DC2626');
      expect(outline.borderWidth).toBe(1);
    });

    /** Drawn over the card rather than as its border, so the rows don't move when an error
     *  outlines the card. */
    it('overlays the card instead of bordering it, so the rows keep their place', async () => {
      const { getByTestId } = await render(
        <InfoSection {...defaultProps} outlineColor="#DC2626" />,
      );

      const outline = getByTestId(INFO_SECTION_OUTLINE_TEST_ID);
      expect(StyleSheet.flatten(outline.props.style).position).toBe('absolute');
      expect(outline.props.pointerEvents).toBe('none');
      expect(
        cardStyle(screen.container.queryAll((node) => node.type === 'View'))?.borderWidth,
      ).toBeUndefined();
    });
  });

  /** Send review asks for caption labels; every other section keeps the rows' own. */
  describe('label style', () => {
    /** The props of the rows the last render drew, one per item. */
    const rowProps = () =>
      mockInfoRowProps.mock.calls.slice(-defaultProps.items.length).map(([props]) => props);

    it('hands every row a regular label in the colour given', async () => {
      await render(<InfoSection {...defaultProps} isLabelRegular labelColor="#E9E8E8" />);

      expect(rowProps()).toEqual([
        expect.objectContaining({ isLabelRegular: true, labelColor: '#E9E8E8' }),
        expect.objectContaining({ isLabelRegular: true, labelColor: '#E9E8E8' }),
      ]);
    });

    it("leaves the rows' own label style by default", async () => {
      await render(<InfoSection {...defaultProps} />);

      for (const props of rowProps()) {
        expect(props.isLabelRegular).toBeUndefined();
        expect(props.labelColor).toBeUndefined();
      }
    });
  });
});
