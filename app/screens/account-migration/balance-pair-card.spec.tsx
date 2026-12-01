import { InfoRow } from '@app/components/card-screen/info-row';
import { light } from '@app/rne-theme/colors';
import theme from '@app/rne-theme/theme';
import { BalancePairCard } from '@app/screens/account-migration/balance-pair-card';
import { ThemeProvider } from '@rn-vui/themed';
import { render, screen } from '@testing-library/react-native';
import type React from 'react';
import { ActivityIndicator, StyleSheet } from 'react-native';

type CardProps = React.ComponentProps<typeof BalancePairCard>;

const baseProps: CardProps = {
  bitcoinLabel: 'Bitcoin balance',
  bitcoinValue: '21,000 sats',
  dollarLabel: 'Dollar balance',
  dollarValue: '$12.34',
};

const renderCard = (props: Partial<CardProps> = {}) =>
  render(
    <ThemeProvider theme={theme}>
      <BalancePairCard {...baseProps} {...props} />
    </ThemeProvider>,
  );

const colorOf = (text: string) => StyleSheet.flatten(screen.getByText(text).props.style).color;

describe('BalancePairCard', () => {
  it('shows the bitcoin and dollar rows with their labels and values', () => {
    renderCard();

    expect(screen.getByText('Bitcoin balance')).toBeTruthy();
    expect(screen.getByText('21,000 sats')).toBeTruthy();
    expect(screen.getByText('Dollar balance')).toBeTruthy();
    expect(screen.getByText('$12.34')).toBeTruthy();
    expect(screen.queryByTestId('dollar-value-pending')).toBeNull();
  });

  it('shows the bitcoin fiat equivalent beside the bitcoin value', () => {
    renderCard({ bitcoinFiat: '≈ $5.00' });

    expect(screen.getByText('≈ $5.00')).toBeTruthy();
  });

  it('passes the fiat equivalent to the bitcoin row only when one is given', () => {
    renderCard({ bitcoinFiat: '≈ $5.00' });
    const [bitcoinRowWithFiat] = screen.UNSAFE_getAllByType(InfoRow);
    expect(bitcoinRowWithFiat.props.secondaryValue).toBe('≈ $5.00');

    screen.unmount();
    renderCard();
    const [bitcoinRow, dollarRow] = screen.UNSAFE_getAllByType(InfoRow);
    expect(bitcoinRow.props.secondaryValue).toBeUndefined();
    expect(dollarRow.props.secondaryValue).toBeUndefined();
  });

  it('renders the dollar value in the regular colour when not muted', () => {
    renderCard();

    expect(colorOf('$12.34')).toBe(light.black);
  });

  it('mutes the dollar value when asked', () => {
    renderCard({ isDollarValueMuted: true });

    expect(colorOf('$12.34')).toBe(light.grey2);
  });

  it('holds back the dollar value behind a spinner while it is pending', () => {
    renderCard({ isDollarValuePending: true });

    expect(screen.getByTestId('dollar-value-pending')).toBeTruthy();
    expect(screen.getByText('Dollar balance')).toBeTruthy();
    expect(screen.queryByText('$12.34')).toBeNull();
    expect(screen.UNSAFE_getByType(ActivityIndicator).props.size).toBe('small');
    expect(colorOf('Dollar balance')).toBe(light.grey1);
    // The bitcoin row keeps rendering while the dollar row waits.
    expect(screen.getByText('21,000 sats')).toBeTruthy();
  });
});
