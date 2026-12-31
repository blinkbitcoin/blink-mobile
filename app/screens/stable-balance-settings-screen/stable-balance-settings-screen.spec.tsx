import { WalletCurrency } from '@app/graphql/generated';
import theme from '@app/rne-theme/theme';
import { StableBalanceSettingsScreen } from '@app/screens/stable-balance-settings-screen';
import { ThemeProvider } from '@rn-vui/themed';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import type React from 'react';

import { flushEffects } from '../../../__tests__/helpers/flush-effects';

jest.mock('react-native-reanimated', () => {
  const RNView = jest.requireActual<typeof import('react-native')>('react-native').View;
  return {
    __esModule: true,
    // The official mock first, so whatever gesture-handler 3 calls into
    // Reanimated is there; this spec's own entries below still win.
    ...jest.requireActual('react-native-reanimated/mock'),
    default: {
      ...jest.requireActual('react-native-reanimated/mock').default,
      View: RNView,
      createAnimatedComponent: (component: React.ComponentType) => component,
    },
    useSharedValue: (initial: number) => ({ value: initial }),
    useAnimatedStyle: () => ({}),
    withTiming: (value: number) => value,
    interpolateColor: () => 'transparent',
    View: RNView,
  };
});

const mockActivate = jest.fn();
const mockDeactivate = jest.fn();
const mockRefresh = jest.fn();
const mockRefreshStableBalanceActive = jest.fn();
const mockWallet = jest.fn();
const mockToggleQuote = jest.fn();
const mockRecordError = jest.fn();
const mockToastShow = jest.fn();

jest.mock('@react-native-firebase/crashlytics', () =>
  jest.requireActual('@mocks/firebase-modular').fromNamespaced('getCrashlytics', {
    __esModule: true,
    default: () => ({ recordError: mockRecordError, log: jest.fn() }),
  }),
);

const mockIsRegionPending = jest.fn(() => false);

jest.mock('@app/hooks/use-dollar-balance-restricted', () => ({
  useDollarBalanceGate: () => ({
    isGated: false,
    isRegionPending: mockIsRegionPending(),
  }),
  useDollarBalanceGated: () => false,
}));

jest.mock('@app/utils/toast', () => ({
  toastShow: (...args: unknown[]) => mockToastShow(...args),
}));

jest.mock('@app/self-custodial/bridge', () => ({
  activateStableBalance: (...args: unknown[]) => mockActivate(...args),
  deactivateStableBalance: (...args: unknown[]) => mockDeactivate(...args),
}));

jest.mock('@app/hooks/use-display-currency', () => ({
  useDisplayCurrency: () => ({
    formatMoneyAmount: ({ moneyAmount }: { moneyAmount: { amount: number } }) =>
      `$${(moneyAmount.amount / 100).toFixed(2)}`,
  }),
}));

jest.mock('@app/hooks/use-price-conversion', () => ({
  usePriceConversion: () => ({
    convertMoneyAmount: (amount: { amount: number }) => amount,
  }),
}));

jest.mock('@app/self-custodial/config', () => ({
  SparkToken: { Label: 'USDB', Ticker: 'USDB' },
}));

jest.mock('@app/self-custodial/providers/wallet', () => ({
  useSelfCustodialWallet: () => mockWallet(),
}));

jest.mock(
  '@app/screens/stable-balance-settings-screen/hooks/use-stable-balance-toggle-quote',
  () => ({
    useStableBalanceToggleQuote: (...args: unknown[]) => mockToggleQuote(...args),
  }),
);

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({
    LL: {
      StableBalance: {
        settingsTitle: () => 'Stable Balance',
        settingsDescription: () => 'Stable Balance description.',
        activationLabel: () => 'Active',
        activeHint: () => 'Holding USD',
        inactiveHint: () => 'Holding BTC only',
        deactivateWarningBody: ({ amount }: { amount: string }) => `You still have ${amount}.`,
        toggleFailedToast: () => 'Could not update Stable Balance. Please try again.',
        toggleModal: {
          activateTitle: () => 'Activate Stable Balance',
          activateBody: () => 'Your BTC will be converted to USDB.',
          activateConfirm: () => 'Activate',
          deactivateTitle: () => 'Deactivate Stable Balance',
          deactivateBody: () => 'Your USDB will be converted back to BTC.',
          deactivateConfirm: () => 'Deactivate',
          cancel: () => 'Cancel',
        },
      },
      ConversionConfirmationScreen: {
        feeLabel: () => 'Conversion fee',
        feeError: () => "Couldn't fetch the conversion fee",
      },
      common: {
        cancel: () => 'Cancel',
        switch: () => 'Switch',
      },
    },
  }),
}));

const renderScreen = async () =>
  render(
    <ThemeProvider theme={theme}>
      <StableBalanceSettingsScreen />
    </ThemeProvider>,
  );

const baseContext = {
  sdk: { updateUserSettings: jest.fn() },
  isStableBalanceActive: false,
  wallets: [
    {
      walletCurrency: WalletCurrency.Btc,
      balance: { amount: 0 },
    },
    {
      walletCurrency: WalletCurrency.Usd,
      balance: { amount: 0 },
    },
  ],
  refreshWallets: mockRefresh,
  refreshStableBalanceActive: mockRefreshStableBalanceActive,
};

const readyQuote = {
  isQuoting: false,
  hasQuoteError: false,
  feeText: '$0.05',
  adjustmentText: null,
};

describe('StableBalanceSettingsScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockActivate.mockResolvedValue(undefined);
    mockDeactivate.mockResolvedValue(undefined);
    mockRefresh.mockResolvedValue(undefined);
    mockRefreshStableBalanceActive.mockResolvedValue(undefined);
    mockWallet.mockReturnValue(baseContext);
    mockToggleQuote.mockReturnValue(readyQuote);
    mockIsRegionPending.mockReturnValue(false);
  });

  it('renders the settings title and description', async () => {
    const { getByText } = await renderScreen();

    expect(getByText('Stable Balance')).toBeTruthy();
    expect(getByText('Stable Balance description.')).toBeTruthy();
  });

  it('shows inactive hint when Stable Balance is off', async () => {
    const { getByText } = await renderScreen();

    expect(getByText('Holding BTC only')).toBeTruthy();
  });

  it('shows active hint when Stable Balance is on', async () => {
    mockWallet.mockReturnValue({ ...baseContext, isStableBalanceActive: true });
    const { getByText } = await renderScreen();

    expect(getByText('Holding USD')).toBeTruthy();
  });

  it('renders without crashing when isStableBalanceActive is undefined (boot-window)', async () => {
    mockWallet.mockReturnValue({ ...baseContext, isStableBalanceActive: undefined });
    const { getByText } = await renderScreen();

    expect(getByText('Stable Balance')).toBeTruthy();
  });

  /**
   * The toggle refuses an activation until the region resolves, and refuses it silently so
   * it never accuses a user the region may yet clear. Disabling the control is what makes
   * that wait legible: otherwise the switch flips on and snaps back with no explanation.
   */
  it('disables the switch while the region is still resolving', async () => {
    mockIsRegionPending.mockReturnValue(true);

    const { getByTestId } = await renderScreen();

    expect(getByTestId('stable-balance-switch').props.accessibilityState.disabled).toBe(true);
  });

  it('enables the switch once the region resolves', async () => {
    const { getByTestId } = await renderScreen();

    expect(getByTestId('stable-balance-switch').props.accessibilityState.disabled).toBe(false);
  });

  /** An accessible row is read as one element, and the switch inside it is never reached. */
  it.each([true, false])(
    'lets a screen reader reach the switch and its state (on: %s)',
    async (isActive) => {
      mockWallet.mockReturnValue({ ...baseContext, isStableBalanceActive: isActive });
      const { container, getByRole } = await renderScreen();

      const toggle = getByRole('switch', { name: 'Active', checked: isActive });
      const groupsHidingTheSwitch = container.queryAll(
        (node) =>
          node !== toggle &&
          node.props.accessible === true &&
          node.queryAll((child) => child === toggle).length > 0,
      );
      expect(groupsHidingTheSwitch).toHaveLength(0);
    },
  );

  it('toggles once when the row is pressed', async () => {
    const { getByText } = await renderScreen();

    await fireEvent.press(getByText('Holding BTC only'));

    await waitFor(() => {
      expect(mockActivate).toHaveBeenCalledTimes(1);
    });

    await flushEffects();
  });

  it('activates directly when BTC balance is zero (no conversion needed)', async () => {
    const { getByTestId, queryByTestId } = await renderScreen();

    await fireEvent(getByTestId('stable-balance-switch'), 'pressIn');

    await waitFor(() => {
      expect(mockActivate).toHaveBeenCalledWith(baseContext.sdk, 'USDB');
    });
    expect(queryByTestId('stable-balance-confirm-modal')).toBeNull();

    await flushEffects();
  });

  it('deactivates directly when USD balance is zero (no conversion needed)', async () => {
    mockWallet.mockReturnValue({ ...baseContext, isStableBalanceActive: true });
    const { getByTestId, queryByTestId } = await renderScreen();

    await fireEvent(getByTestId('stable-balance-switch'), 'pressIn');

    await waitFor(() => {
      expect(mockDeactivate).toHaveBeenCalledWith(baseContext.sdk);
    });
    expect(queryByTestId('stable-balance-confirm-modal')).toBeNull();

    await flushEffects();
  });

  it('shows confirm modal with fee on activate when BTC balance > 0', async () => {
    mockWallet.mockReturnValue({
      ...baseContext,
      wallets: [
        { walletCurrency: WalletCurrency.Btc, balance: { amount: 5000 } },
        { walletCurrency: WalletCurrency.Usd, balance: { amount: 0 } },
      ],
    });
    const { getByTestId, getByText } = await renderScreen();

    await fireEvent(getByTestId('stable-balance-switch'), 'pressIn');

    expect(getByTestId('stable-balance-confirm-modal')).toBeTruthy();
    expect(getByText('Activate Stable Balance')).toBeTruthy();
    expect(getByText('$0.05')).toBeTruthy();
    expect(mockActivate).not.toHaveBeenCalled();

    await flushEffects();
  });

  it('shows confirm modal with fee on deactivate when USD balance > 0', async () => {
    mockWallet.mockReturnValue({
      ...baseContext,
      isStableBalanceActive: true,
      wallets: [
        { walletCurrency: WalletCurrency.Btc, balance: { amount: 1000 } },
        { walletCurrency: WalletCurrency.Usd, balance: { amount: 500 } },
      ],
    });
    const { getByTestId, getByText } = await renderScreen();

    await fireEvent(getByTestId('stable-balance-switch'), 'pressIn');

    expect(getByTestId('stable-balance-confirm-modal')).toBeTruthy();
    expect(getByText('Deactivate Stable Balance')).toBeTruthy();
    expect(getByText('You still have $5.00.')).toBeTruthy();
    expect(getByText('$0.05')).toBeTruthy();
    expect(mockDeactivate).not.toHaveBeenCalled();

    await flushEffects();
  });

  it('runs activation when the user confirms on the modal', async () => {
    mockWallet.mockReturnValue({
      ...baseContext,
      wallets: [
        { walletCurrency: WalletCurrency.Btc, balance: { amount: 5000 } },
        { walletCurrency: WalletCurrency.Usd, balance: { amount: 0 } },
      ],
    });
    const { getByTestId, getByText } = await renderScreen();

    await fireEvent(getByTestId('stable-balance-switch'), 'pressIn');
    await fireEvent.press(getByText('Activate'));

    await waitFor(() => {
      expect(mockActivate).toHaveBeenCalledWith(baseContext.sdk, 'USDB');
    });

    await flushEffects();
  });

  it('runs deactivation when the user confirms on the modal', async () => {
    mockWallet.mockReturnValue({
      ...baseContext,
      isStableBalanceActive: true,
      wallets: [
        { walletCurrency: WalletCurrency.Btc, balance: { amount: 1000 } },
        { walletCurrency: WalletCurrency.Usd, balance: { amount: 500 } },
      ],
    });
    const { getByTestId, getAllByText } = await renderScreen();

    await fireEvent(getByTestId('stable-balance-switch'), 'pressIn');
    // Two "Deactivate" strings: hint text and modal button — press the last (button)
    const deactivateButtons = getAllByText('Deactivate');
    await fireEvent.press(deactivateButtons[deactivateButtons.length - 1]);

    await waitFor(() => {
      expect(mockDeactivate).toHaveBeenCalledWith(baseContext.sdk);
    });

    await flushEffects();
  });

  it('cancels the toggle without invoking the SDK when the user dismisses the modal', async () => {
    mockWallet.mockReturnValue({
      ...baseContext,
      wallets: [
        { walletCurrency: WalletCurrency.Btc, balance: { amount: 5000 } },
        { walletCurrency: WalletCurrency.Usd, balance: { amount: 0 } },
      ],
    });
    const { getByTestId, getByText } = await renderScreen();

    await fireEvent(getByTestId('stable-balance-switch'), 'pressIn');
    await fireEvent.press(getByText('Cancel'));

    expect(mockActivate).not.toHaveBeenCalled();
    expect(mockDeactivate).not.toHaveBeenCalled();

    await flushEffects();
  });

  it('does not invoke the SDK when it is null (inactive wallet)', async () => {
    mockWallet.mockReturnValue({ ...baseContext, sdk: null });

    const { getByTestId } = await renderScreen();

    await fireEvent(getByTestId('stable-balance-switch'), 'pressIn');

    await flushEffects();

    expect(mockActivate).not.toHaveBeenCalled();
    expect(mockDeactivate).not.toHaveBeenCalled();
  });

  it('calls refreshStableBalanceActive before refreshWallets after activating', async () => {
    const { getByTestId } = await renderScreen();

    await fireEvent(getByTestId('stable-balance-switch'), 'pressIn');

    await waitFor(() => {
      expect(mockRefreshStableBalanceActive).toHaveBeenCalledTimes(1);
      expect(mockRefresh).toHaveBeenCalledTimes(1);
    });
    const refreshActiveOrder = mockRefreshStableBalanceActive.mock.invocationCallOrder[0];
    const refreshWalletsOrder = mockRefresh.mock.invocationCallOrder[0];
    expect(refreshActiveOrder).toBeLessThan(refreshWalletsOrder);

    await flushEffects();
  });

  it('records to crashlytics and shows error toast when activation rejects', async () => {
    const failure = new Error('update failed');
    mockActivate.mockRejectedValueOnce(failure);
    const { getByTestId } = await renderScreen();

    await fireEvent(getByTestId('stable-balance-switch'), 'pressIn');

    await waitFor(() => {
      expect(mockRecordError).toHaveBeenCalledWith(failure);
      expect(mockToastShow).toHaveBeenCalledTimes(1);
    });
    expect(mockToastShow.mock.calls[0][0].type).toBe('error');
    expect(mockRefresh).not.toHaveBeenCalled();
    expect(mockRefreshStableBalanceActive).not.toHaveBeenCalled();

    await flushEffects();
  });

  it('treats missing BTC and USD wallets as zero balances and toggles directly', async () => {
    mockWallet.mockReturnValue({ ...baseContext, wallets: [] });
    const { getByTestId, queryByTestId } = await renderScreen();

    await fireEvent(getByTestId('stable-balance-switch'), 'pressIn');

    await waitFor(() => {
      expect(mockActivate).toHaveBeenCalledWith(baseContext.sdk, 'USDB');
    });
    expect(queryByTestId('stable-balance-confirm-modal')).toBeNull();
    expect(mockToggleQuote).toHaveBeenCalledWith({
      fromCurrency: WalletCurrency.Usd,
      sourceBalance: 0,
      enabled: false,
    });

    await flushEffects();
  });

  it('records to crashlytics and shows error toast when deactivation rejects', async () => {
    const failure = new Error('deactivate failed');
    mockDeactivate.mockRejectedValueOnce(failure);
    mockWallet.mockReturnValue({ ...baseContext, isStableBalanceActive: true });
    const { getByTestId } = await renderScreen();

    await fireEvent(getByTestId('stable-balance-switch'), 'pressIn');

    await waitFor(() => {
      expect(mockRecordError).toHaveBeenCalledWith(failure);
      expect(mockToastShow).toHaveBeenCalledTimes(1);
    });
    /** The refresh still runs after a failed deactivation, re-syncing the
     *  switch with the source of truth. */
    expect(mockRefresh).toHaveBeenCalledTimes(1);
    expect(mockRefreshStableBalanceActive).toHaveBeenCalledTimes(1);

    await flushEffects();
  });
});
