import { light } from '@app/rne-theme/colors';
import theme from '@app/rne-theme/theme';
import { BalancePairCard } from '@app/screens/account-migration/balance-pair-card';
import { ThemeProvider } from '@rn-vui/themed';
import { render, screen } from '@testing-library/react-native';
import type React from 'react';
import { StyleSheet } from 'react-native';

type InfoRowProps = React.ComponentProps<
  typeof import('@app/components/card-screen/info-row').InfoRow
>;

/** Records the props each InfoRow receives, in render order, and still renders the real row. */
const mockInfoRow = jest.fn<void, [InfoRowProps]>();
jest.mock('@app/components/card-screen/info-row', () => {
  const actual = jest.requireActual('@app/components/card-screen/info-row');
  return {
    ...actual,
    InfoRow: (props: InfoRowProps) => {
      mockInfoRow(props);
      return <actual.InfoRow {...props} />;
    },
  };
});

/** The rows of the latest render: the card always draws them bitcoin first, then dollar. */
const renderedInfoRows = (count: number): InfoRowProps[] =>
  mockInfoRow.mock.calls.slice(-count).map(([props]) => props);

type CardProps = React.ComponentProps<typeof BalancePairCard>;

const baseProps: CardProps = {
  bitcoinLabel: 'Bitcoin balance',
  bitcoinValue: '21,000 sats',
  dollarLabel: 'Dollar balance',
  dollarValue: '$12.34',
};

const renderCard = async (props: Partial<CardProps> = {}) =>
  render(
    <ThemeProvider theme={theme}>
      <BalancePairCard {...baseProps} {...props} />
    </ThemeProvider>,
  );

const colorOf = (text: string) => StyleSheet.flatten(screen.getByText(text).props.style).color;

describe('BalancePairCard', () => {
  it('shows the bitcoin and dollar rows with their labels and values', async () => {
    await renderCard();

    expect(screen.getByText('Bitcoin balance')).toBeTruthy();
    expect(screen.getByText('21,000 sats')).toBeTruthy();
    expect(screen.getByText('Dollar balance')).toBeTruthy();
    expect(screen.getByText('$12.34')).toBeTruthy();
    expect(screen.queryByTestId('dollar-value-pending')).toBeNull();
  });

  it('shows the bitcoin fiat equivalent beside the bitcoin value', async () => {
    await renderCard({ bitcoinFiat: '≈ $5.00' });

    expect(screen.getByText('≈ $5.00')).toBeTruthy();
  });

  it('passes the fiat equivalent to the bitcoin row only when one is given', async () => {
    await renderCard({ bitcoinFiat: '≈ $5.00' });
    const [bitcoinRowWithFiat] = renderedInfoRows(2);
    expect(bitcoinRowWithFiat.label).toBe('Bitcoin balance');
    expect(bitcoinRowWithFiat.secondaryValue).toBe('≈ $5.00');

    await screen.unmount();
    await renderCard();
    const [bitcoinRow, dollarRow] = renderedInfoRows(2);
    expect(bitcoinRow.label).toBe('Bitcoin balance');
    expect(bitcoinRow.secondaryValue).toBeUndefined();
    expect(dollarRow.label).toBe('Dollar balance');
    expect(dollarRow.secondaryValue).toBeUndefined();
  });

  it('renders the dollar value in the regular colour when not muted', async () => {
    await renderCard();

    expect(colorOf('$12.34')).toBe(light.textOnBackground);
  });

  it('mutes the dollar value when asked', async () => {
    await renderCard({ isDollarValueMuted: true });

    expect(colorOf('$12.34')).toBe(light.textMuted);
  });

  it('holds back the dollar value behind a spinner while it is pending', async () => {
    await renderCard({ isDollarValuePending: true });

    expect(screen.getByTestId('dollar-value-pending')).toBeTruthy();
    expect(screen.getByText('Dollar balance')).toBeTruthy();
    expect(screen.queryByText('$12.34')).toBeNull();
    const spinners = screen.container.queryAll((node) => node.type === 'ActivityIndicator');
    expect(spinners).toHaveLength(1);
    expect(spinners[0].props.size).toBe('small');
    expect(colorOf('Dollar balance')).toBe(light.textSecondary);
    // The bitcoin row keeps rendering while the dollar row waits.
    expect(screen.getByText('21,000 sats')).toBeTruthy();
  });
});
