import { WalletSwitch } from '@app/components/wallet-switch';
import { WalletCurrency } from '@app/graphql/generated';
import { render, screen } from '@testing-library/react-native';
import type React from 'react';
import { StyleSheet } from 'react-native';

jest.mock('@rn-vui/themed', () => ({
  useTheme: () => ({ theme: { colors: { textSecondary: 'textSecondary' } } }),
  makeStyles: (factory: () => Record<string, object>) => () => factory(),
}));

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({
    LL: { common: { bitcoin: () => 'Bitcoin', dollar: () => 'Dollar' } },
  }),
}));

const mockTriggerSpin = jest.fn();
jest.mock('@app/components/animations', () => ({
  useAlternatingSpin: () => ({ triggerSpin: mockTriggerSpin, spinStyle: { spin: true } }),
}));

const mockOnPillLayout = jest.fn((currency: string) => `layout-${currency}`);
const mockPillProps = jest.fn();
jest.mock('@app/components/atomic/currency-pill', () => {
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    CurrencyPill: (props: { currency: string }) => {
      mockPillProps(props);
      return <View testID={`currency-pill-${props.currency}`} />;
    },
    useEqualPillWidth: () => ({ widthStyle: { width: 90 }, onPillLayout: mockOnPillLayout }),
  };
});

jest.mock('@app/components/atomic/blink-icon', () => {
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    BlinkIcon: ({ name }: { name: string }) => <View testID={`blink-icon-${name}`} />,
  };
});

jest.mock('react-native-reanimated', () => {
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return { __esModule: true, default: { View } };
});

/** The view around the swap icon, which carries the spin and the hidden style. */
const iconWrapper = () => {
  const icon = screen.getByTestId('blink-icon-refresh');
  if (!icon.parent) throw new Error('the icon has no wrapper');
  return icon.parent;
};

const renderSwitch = (props: Partial<React.ComponentProps<typeof WalletSwitch>> = {}) =>
  render(<WalletSwitch currency={WalletCurrency.Btc} canToggle {...props} />);

describe('WalletSwitch', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('shows the pill of the current wallet at the shared pill width', async () => {
    await renderSwitch();

    expect(screen.getByTestId('currency-pill-BTC')).toBeTruthy();
    expect(mockPillProps).toHaveBeenLastCalledWith(
      expect.objectContaining({
        containerSize: 'medium',
        containerStyle: { width: 90 },
        onLayout: 'layout-BTC',
      }),
    );
  });

  it('measures no pill for All, which takes the wallet names width', async () => {
    await renderSwitch({ currency: 'ALL' });

    expect(mockPillProps).toHaveBeenLastCalledWith(
      expect.objectContaining({ currency: 'ALL', onLayout: undefined }),
    );
  });

  it('shows the swap icon, spinning, while there is a wallet to switch to', async () => {
    await renderSwitch();

    expect(StyleSheet.flatten(iconWrapper().props.style)).toEqual({ spin: true });
  });

  it('keeps the icon space but hides the icon when there is no wallet to switch to', async () => {
    await renderSwitch({ canToggle: false });

    expect(StyleSheet.flatten(iconWrapper().props.style)).toEqual({ spin: true, opacity: 0 });
  });

  it('drops the icon entirely for a read-out', async () => {
    await renderSwitch({ hasSwapIcon: false });

    expect(screen.queryByTestId('blink-icon-refresh')).toBeNull();
  });

  it('spins once the wallet changes, and not on the first render', async () => {
    const { rerender } = await renderSwitch();
    expect(mockTriggerSpin).not.toHaveBeenCalled();

    await rerender(<WalletSwitch currency={WalletCurrency.Btc} canToggle />);
    expect(mockTriggerSpin).not.toHaveBeenCalled();

    await rerender(<WalletSwitch currency={WalletCurrency.Usd} canToggle />);
    expect(mockTriggerSpin).toHaveBeenCalledTimes(1);
  });
});
