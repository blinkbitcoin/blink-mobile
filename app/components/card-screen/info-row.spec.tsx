import { InfoRow } from '@app/components/card-screen/info-row';
import { render, screen } from '@testing-library/react-native';
import type React from 'react';
import { Text as RNText, StyleSheet } from 'react-native';

/** Real style fragments (not empty stubs) so a prop that fails to apply its style is
 *  actually caught by the assertions below, instead of passing against `{}`. */
jest.mock('@rn-vui/themed', () => ({
  Text: (props: React.ComponentProps<typeof RNText>) => <RNText {...props} />,
  useTheme: () => ({
    theme: {
      colors: {
        textOnBackground: '#000000',
        textMuted: '#666666',
        success: '#00C853',
        error: '#FF1744',
      },
    },
  }),
  makeStyles: () => () => ({
    container: { flexDirection: 'row' },
    label: { fontWeight: '700', color: '#666666' },
    regularLabel: { fontWeight: '400' },
    value: { fontWeight: '700' },
    mutedValue: { color: '#666666', fontWeight: '400' },
    secondaryValue: { fontWeight: '400' },
    loadingSlot: { flex: 1 },
    hidden: { opacity: 0 },
    spinner: { position: 'absolute' },
  }),
}));

describe('InfoRow', () => {
  const defaultProps = {
    label: 'Test Label',
    value: 'Test Value',
  };

  describe('rendering', () => {
    it('renders without crashing', async () => {
      const { toJSON } = await render(<InfoRow {...defaultProps} />);

      expect(toJSON()).toBeTruthy();
    });

    it('displays the label correctly', async () => {
      const { getByText } = await render(<InfoRow {...defaultProps} />);

      expect(getByText('Test Label')).toBeTruthy();
    });

    it('displays the value correctly', async () => {
      const { getByText } = await render(<InfoRow {...defaultProps} />);

      expect(getByText('Test Value')).toBeTruthy();
    });

    it('displays both label and value', async () => {
      const { getByText } = await render(<InfoRow label="Card Type" value="Virtual" />);

      expect(getByText('Card Type')).toBeTruthy();
      expect(getByText('Virtual')).toBeTruthy();
    });
  });

  describe('with custom value color', () => {
    it('paints the value with the given valueColor', async () => {
      const { getByText } = await render(<InfoRow {...defaultProps} valueColor="#00C853" />);

      const style = StyleSheet.flatten(getByText('Test Value').props.style);
      expect(style.color).toBe('#00C853');
    });

    it('uses success color for an active status', async () => {
      const { getByText } = await render(
        <InfoRow label="Status" value="Active" valueColor="#00C853" />,
      );

      expect(StyleSheet.flatten(getByText('Active').props.style).color).toBe('#00C853');
    });

    it('uses error color for an inactive status', async () => {
      const { getByText } = await render(
        <InfoRow label="Status" value="Frozen" valueColor="#FF1744" />,
      );

      expect(StyleSheet.flatten(getByText('Frozen').props.style).color).toBe('#FF1744');
    });
  });

  describe('different content types', () => {
    it('renders with date format', async () => {
      const { getByText } = await render(<InfoRow label="Issued" value="Jan 15, 2024" />);

      expect(getByText('Issued')).toBeTruthy();
      expect(getByText('Jan 15, 2024')).toBeTruthy();
    });

    it('renders with network name', async () => {
      const { getByText } = await render(<InfoRow label="Network" value="Mastercard" />);

      expect(getByText('Network')).toBeTruthy();
      expect(getByText('Mastercard')).toBeTruthy();
    });

    it('renders with card type', async () => {
      const { getByText } = await render(<InfoRow label="Card Type" value="Virtual prepaid" />);

      expect(getByText('Card Type')).toBeTruthy();
      expect(getByText('Virtual prepaid')).toBeTruthy();
    });

    it('renders with empty value', async () => {
      const { getByText } = await render(<InfoRow label="Empty Field" value="" />);

      expect(getByText('Empty Field')).toBeTruthy();
    });

    it('renders with long value', async () => {
      const longValue = 'This is a very long value that might need to wrap';
      const { getByText } = await render(<InfoRow label="Long" value={longValue} />);

      expect(getByText(longValue)).toBeTruthy();
    });
  });

  describe('without valueColor', () => {
    it("falls back to the theme's default color", async () => {
      const { getByText } = await render(<InfoRow {...defaultProps} />);

      expect(StyleSheet.flatten(getByText('Test Value').props.style).color).toBe('#000000');
    });
  });

  describe('with isValueMuted', () => {
    it('applies the muted value style and ignores valueColor', async () => {
      const { getByText } = await render(
        <InfoRow
          label="New Dollar Balance"
          value="not available"
          valueColor="#00C853"
          isValueMuted
        />,
      );

      const style = StyleSheet.flatten(getByText('not available').props.style);
      expect(style.color).toBe('#666666');
      expect(style.fontWeight).toBe('400');
    });

    it('keeps the bold value style when not muted', async () => {
      const { getByText } = await render(<InfoRow {...defaultProps} />);

      expect(StyleSheet.flatten(getByText('Test Value').props.style).fontWeight).toBe('700');
    });
  });

  describe('with isLabelRegular', () => {
    it('renders the label at regular weight', async () => {
      const { getByText } = await render(
        <InfoRow label="Current Bitcoin Balance" value="21,493 SAT" isLabelRegular />,
      );

      expect(StyleSheet.flatten(getByText('Current Bitcoin Balance').props.style).fontWeight).toBe(
        '400',
      );
    });

    it('uses the bold label style by default', async () => {
      const { getByText } = await render(<InfoRow {...defaultProps} />);

      expect(StyleSheet.flatten(getByText('Test Label').props.style).fontWeight).toBe('700');
    });
  });

  /** Send review reads its labels as captions: regular, in textSecondary. */
  describe('with labelColor', () => {
    it('draws the label in the colour given', async () => {
      const { getByText } = await render(
        <InfoRow {...defaultProps} isLabelRegular labelColor="#E9E8E8" />,
      );

      const label = StyleSheet.flatten(getByText('Test Label').props.style);
      expect(label.color).toBe('#E9E8E8');
      expect(label.fontWeight).toBe('400');
    });

    it('keeps the muted label colour without one', async () => {
      const { getByText } = await render(<InfoRow {...defaultProps} isLabelRegular />);

      expect(StyleSheet.flatten(getByText('Test Label').props.style).color).toBe('#666666');
    });

    it('leaves the value bold in the text colour', async () => {
      const { getByText } = await render(
        <InfoRow {...defaultProps} isLabelRegular labelColor="#E9E8E8" />,
      );

      const value = StyleSheet.flatten(getByText('Test Value').props.style);
      expect(value.fontWeight).toBe('700');
      expect(value.color).toBe('#000000');
    });
  });

  describe('with secondaryValue', () => {
    it('renders the value together with its secondary part', async () => {
      const { getByText } = await render(
        <InfoRow label="Current Bitcoin Balance" value="21,493 SAT" secondaryValue=" ($22.42)" />,
      );

      expect(getByText('21,493 SAT ($22.42)')).toBeTruthy();
    });
  });

  describe('with loading', () => {
    it('shows a spinner in place of the value', async () => {
      const { queryByText } = await render(<InfoRow label="Fee" value="$0.10" loading />);

      expect(queryByText('$0.10')).toBeNull();
      expect(screen.container.queryAll((node) => node.type === 'ActivityIndicator')).toHaveLength(
        1,
      );
    });

    /** An invisible line of value text holds the row's height, so the row doesn't jump
     *  when the value replaces the spinner. */
    it('keeps a hidden line of value text to hold the row height', async () => {
      await render(<InfoRow label="Fee" value="$0.10" loading />);

      const spacer = screen.container
        .queryAll((node) => node.type === 'Text')
        .find((node) => StyleSheet.flatten(node.props.style)?.opacity === 0);
      expect(spacer).toBeDefined();
      expect(StyleSheet.flatten(spacer?.props.style).fontWeight).toBe('700');
    });

    it('shows the value and no spinner when not loading', async () => {
      const { getByText } = await render(<InfoRow label="Fee" value="$0.10" />);

      expect(getByText('$0.10')).toBeTruthy();
      expect(screen.container.queryAll((node) => node.type === 'ActivityIndicator')).toHaveLength(
        0,
      );
    });
  });

  describe('with valueTestId', () => {
    it('tags the value text', async () => {
      const { getByTestId } = await render(
        <InfoRow label="Fee" value="$0.10" valueTestId="Successful Fee" />,
      );

      expect(getByTestId('Successful Fee').props.children).toContain('$0.10');
    });
  });

  describe('screen reader', () => {
    /** Read as one row, not a label and a test-ID-named value. */
    it('reads the label and value together', async () => {
      await render(
        <InfoRow
          label="Fee"
          value="12 SAT"
          secondaryValue="($0.01)"
          valueTestId="Successful Fee"
        />,
      );

      expect(screen.getByLabelText('Fee, 12 SAT, ($0.01)')).toBeTruthy();
      expect(screen.queryByLabelText('Successful Fee')).toBeNull();
    });

    it('reads only the label, and busy, while the value loads', async () => {
      await render(<InfoRow label="Fee" value="" loading />);

      expect(screen.getByLabelText('Fee').props.accessibilityState).toEqual({
        busy: true,
      });
    });
  });
});
