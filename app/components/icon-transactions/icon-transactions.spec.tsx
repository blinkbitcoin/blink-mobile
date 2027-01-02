import { IconTransaction } from '@app/components/icon-transactions';
import { WalletCurrency } from '@app/graphql/generated';
import theme from '@app/rne-theme/theme';
import { ThemeProvider } from '@rn-vui/themed';
import { render } from '@testing-library/react-native';
import React from 'react';

// The svg transform stubs every icon identically; give each one an identity. Function
// declarations are hoisted, so the hoisted jest.mock factories can call them.
function MockSvgIcon({ testID, color }: { testID: string; color: string }) {
  return React.createElement('View', { testID, color });
}
function mockSvgIcon(testID: string) {
  const icon = ({ color }: { color: string }) =>
    React.createElement(MockSvgIcon, { testID, color });
  icon.displayName = testID;
  return icon;
}
jest.mock('@app/assets/icons-redesign/bitcoin.svg', () => mockSvgIcon('icon-onchain'));
jest.mock('@app/assets/icons-redesign/dollar.svg', () => mockSvgIcon('icon-dollar'));
jest.mock('@app/assets/icons-redesign/lightning.svg', () => mockSvgIcon('icon-lightning'));

const { lightColors } = theme;
if (!lightColors) throw new Error('the theme has no light colors');
const colors = lightColors;

const renderIcon = async (props: Partial<React.ComponentProps<typeof IconTransaction>>) =>
  render(
    <ThemeProvider theme={theme}>
      <IconTransaction
        isReceive={true}
        walletCurrency={WalletCurrency.Btc}
        onChain={false}
        {...props}
      />
    </ThemeProvider>,
  );

describe('IconTransaction', () => {
  it('shows a primary lightning icon for an off-chain bitcoin transaction', async () => {
    const { getByTestId, queryByTestId } = await renderIcon({});

    expect(getByTestId('icon-lightning').props.color).toBe(colors.accent);
    expect(queryByTestId('icon-onchain')).toBeNull();
  });

  it('shows the lightning icon for a pending off-chain bitcoin transaction too', async () => {
    const { getByTestId } = await renderIcon({ pending: true });

    expect(getByTestId('icon-lightning').props.color).toBe(colors.accent);
  });

  it('treats a missing onChain flag as off-chain', async () => {
    const { getByTestId } = await renderIcon({ onChain: undefined });

    expect(getByTestId('icon-lightning')).toBeTruthy();
  });

  it('shows a primary on-chain icon for a settled on-chain bitcoin transaction', async () => {
    const { getByTestId, queryByTestId } = await renderIcon({ onChain: true });

    expect(getByTestId('icon-onchain').props.color).toBe(colors.accent);
    expect(queryByTestId('icon-lightning')).toBeNull();
  });

  it('greys out the on-chain icon while the transaction is pending', async () => {
    const { getByTestId } = await renderIcon({ onChain: true, pending: true });

    expect(getByTestId('icon-onchain').props.color).toBe(colors.textDisabled);
  });

  it('shows a primary dollar icon for a dollar transaction, on-chain or not', async () => {
    const offChain = await renderIcon({ walletCurrency: WalletCurrency.Usd });
    expect(offChain.getByTestId('icon-dollar').props.color).toBe(colors.accent);
    await offChain.unmount();

    const onChainPending = await renderIcon({
      walletCurrency: WalletCurrency.Usd,
      onChain: true,
      pending: true,
    });
    expect(onChainPending.getByTestId('icon-dollar').props.color).toBe(colors.accent);
  });

  it('renders an empty view for an unknown currency', async () => {
    const { queryByTestId, toJSON } = await renderIcon({
      walletCurrency: 'EUR' as WalletCurrency,
    });

    expect(queryByTestId('icon-lightning')).toBeNull();
    expect(queryByTestId('icon-onchain')).toBeNull();
    expect(queryByTestId('icon-dollar')).toBeNull();
    expect(toJSON()).toEqual(expect.objectContaining({ type: 'View', children: [] }));
  });
});
