import { DeleteAccount } from '@app/screens/settings-screen/self-custodial/delete-account';
import { AccountStatus, AccountType } from '@app/types/wallet';
import { Network as mockSparkNetwork } from '@breeztech/breez-sdk-spark-react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import React from 'react';

const TEST_SC_ACCOUNT_ID = 'test-self-custodial-uuid';

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ dispatch: jest.fn(), navigate: jest.fn() }),
  CommonActions: { reset: (args: unknown) => ({ type: 'reset', payload: args }) },
}));

jest.mock('@rn-vui/themed', () => {
  const colors: Record<string, string> = {
    surfaceInteractive: '#f5f5f5',
    accent: '#fc5805',
    textOnBackground: '#000',
    backgroundDefault: '#fff',
    warning: '#F59E0B',
  };
  return {
    makeStyles:
      (
        fn: (
          theme: { colors: Record<string, string> },
          params: Record<string, unknown>,
        ) => Record<string, object>,
      ) =>
      (params: Record<string, unknown> = {}) =>
        fn({ colors }, params),
    Text: ({ children, ...props }: { children: React.ReactNode }) =>
      React.createElement('Text', props, children),
    Overlay: ({ isVisible, children }: { isVisible: boolean; children: React.ReactNode }) =>
      isVisible ? React.createElement('View', { testID: 'deleting-overlay' }, children) : null,
    useTheme: () => ({ theme: { colors, mode: 'light' } }),
  };
});

jest.mock('@app/components/card-screen', () => ({
  InfoCard: ({ title }: { title: string }) =>
    React.createElement('Text', { testID: 'info-card' }, title),
}));

jest.mock('@app/screens/settings-screen/button', () => ({
  SettingsButton: ({ onPress, title }: { onPress: () => void; title: string }) =>
    React.createElement(
      'Pressable',
      { onPress, testID: 'danger-zone-delete-button' },
      React.createElement('Text', {}, title),
    ),
}));

const lastWarningProps: {
  isVisible?: boolean;
  onClose?: () => void;
  wallets?: readonly { balance: { amount: number } }[];
} = {};
jest.mock('@app/screens/settings-screen/self-custodial/delete-account-has-funds-modal', () => ({
  DeleteAccountHasFundsModal: (props: {
    isVisible: boolean;
    onClose: () => void;
    wallets: readonly { balance: { amount: number } }[];
  }) => {
    lastWarningProps.isVisible = props.isVisible;
    lastWarningProps.onClose = props.onClose;
    lastWarningProps.wallets = props.wallets;
    return props.isVisible ? React.createElement('View', { testID: 'warning-modal' }) : null;
  },
}));

const lastConfirmProps: {
  isVisible?: boolean;
  onClose?: () => void;
  onConfirm?: () => void | Promise<void>;
} = {};
jest.mock('@app/screens/settings-screen/self-custodial/delete-account-confirm-modal', () => ({
  DeleteAccountConfirmModal: (props: {
    isVisible: boolean;
    onClose: () => void;
    onConfirm: () => void | Promise<void>;
  }) => {
    lastConfirmProps.isVisible = props.isVisible;
    lastConfirmProps.onClose = props.onClose;
    lastConfirmProps.onConfirm = props.onConfirm;
    return props.isVisible ? React.createElement('View', { testID: 'confirm-modal' }) : null;
  },
}));

const mockDeleteWallet = jest.fn().mockResolvedValue(undefined);
let mockDeleteState = 'idle';
jest.mock('@app/self-custodial/hooks/use-delete-account', () => ({
  useDeleteAccount: () => ({
    state: mockDeleteState,
    error: null,
    deleteWallet: mockDeleteWallet,
  }),
}));

const mockUseSelfCustodialWallet = jest.fn();
jest.mock('@app/self-custodial/providers/wallet', () => ({
  useSelfCustodialWallet: () => mockUseSelfCustodialWallet(),
}));

let mockNetwork = mockSparkNetwork.Mainnet;
const mockRouteAfterLogout = jest.fn();

/** The shared logout route reaches the lock context, which pulls in native boot code this
 *  screen never touches; only the way out it hands back is stood in for. */
jest.mock('@app/hooks/use-logout-and-route', () => ({
  useLogoutAndRoute: () => ({ routeAfterLogout: mockRouteAfterLogout }),
}));

jest.mock('@app/self-custodial/hooks/use-spark-network', () => ({
  useSparkNetwork: () => mockNetwork,
}));

const mockFormatMoneyAmount = jest.fn(
  ({ moneyAmount }: { moneyAmount: { amount: number; currencyCode: string } }) =>
    `${moneyAmount.currencyCode} ${moneyAmount.amount}`,
);
jest.mock('@app/hooks/use-display-currency', () => ({
  useDisplayCurrency: () => ({ formatMoneyAmount: mockFormatMoneyAmount }),
}));

const selfCustodialAccount = {
  id: TEST_SC_ACCOUNT_ID,
  type: AccountType.SelfCustodial,
  label: 'Spark',
  selected: true,
  status: AccountStatus.RequiresRestore,
};
let mockActiveAccount: { id: string; type: AccountType } | undefined = selfCustodialAccount;
jest.mock('@app/hooks/use-account-registry', () => ({
  useAccountRegistry: () => ({ activeAccount: mockActiveAccount }),
}));

/** A spy over the real routing, so the way out each outcome takes runs as it does in the app. */
const mockNavigateAfterAccountDelete = jest.fn();
jest.mock('@app/screens/settings-screen/self-custodial/navigate-after-account-delete', () => {
  const actual = jest.requireActual(
    '@app/screens/settings-screen/self-custodial/navigate-after-account-delete',
  );
  return {
    navigateAfterAccountDelete: (...args: Parameters<typeof actual.navigateAfterAccountDelete>) => {
      mockNavigateAfterAccountDelete(...args);
      actual.navigateAfterAccountDelete(...args);
    },
  };
});

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({
    LL: {
      AccountScreen: { pleaseWait: () => 'Please wait' },
      SelfCustodialDelete: {
        dangerZoneImportantTitle: () => 'Important',
        dangerZoneBulletReinstated: () => 'Deleted account cannot be reinstated',
        dangerZoneBulletPermanent: () => 'Account deletion is permanent',
        dangerZoneBulletEmpty: () => 'Make sure account is empty',
        dangerZoneDeleteButton: () => 'Delete account and data',
      },
    },
  }),
}));

const emptyWallet = (id: string, currency: 'BTC' | 'USD') => ({
  id,
  walletCurrency: currency,
  balance: { amount: 0, currency, currencyCode: currency },
  transactions: [],
});

const fundedWallet = (id: string, currency: 'BTC' | 'USD', amount: number) => ({
  id,
  walletCurrency: currency,
  balance: { amount, currency, currencyCode: currency },
  transactions: [],
});

describe('DeleteAccount', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockNetwork = mockSparkNetwork.Mainnet;
    lastWarningProps.isVisible = undefined;
    lastConfirmProps.isVisible = undefined;
    mockDeleteState = 'idle';
    mockActiveAccount = selfCustodialAccount;
    mockDeleteWallet.mockResolvedValue(undefined);
  });

  it('opens the confirm modal when both wallets are empty', async () => {
    mockUseSelfCustodialWallet.mockReturnValue({
      wallets: [emptyWallet('btc', 'BTC'), emptyWallet('usd', 'USD')],
    });

    const { getByTestId, queryByTestId } = await render(<DeleteAccount />);
    await fireEvent.press(getByTestId('danger-zone-delete-button'));

    expect(getByTestId('confirm-modal')).toBeTruthy();
    expect(queryByTestId('warning-modal')).toBeNull();
  });

  it('opens the warning modal (not confirm) when the BTC wallet has a balance', async () => {
    mockUseSelfCustodialWallet.mockReturnValue({
      wallets: [fundedWallet('btc', 'BTC', 21000), emptyWallet('usd', 'USD')],
    });

    const { getByTestId, queryByTestId } = await render(<DeleteAccount />);
    await fireEvent.press(getByTestId('danger-zone-delete-button'));

    expect(getByTestId('warning-modal')).toBeTruthy();
    expect(queryByTestId('confirm-modal')).toBeNull();
    expect(mockDeleteWallet).not.toHaveBeenCalled();
  });

  it('opens the warning modal when only the USD wallet has a balance', async () => {
    mockUseSelfCustodialWallet.mockReturnValue({
      wallets: [emptyWallet('btc', 'BTC'), fundedWallet('usd', 'USD', 500)],
    });

    const { getByTestId, queryByTestId } = await render(<DeleteAccount />);
    await fireEvent.press(getByTestId('danger-zone-delete-button'));

    expect(getByTestId('warning-modal')).toBeTruthy();
    expect(queryByTestId('confirm-modal')).toBeNull();
  });

  it('warning onClose hides the warning without calling deleteWallet', async () => {
    mockUseSelfCustodialWallet.mockReturnValue({
      wallets: [fundedWallet('btc', 'BTC', 1), emptyWallet('usd', 'USD')],
    });

    const { getByTestId, queryByTestId, rerender } = await render(<DeleteAccount />);
    await fireEvent.press(getByTestId('danger-zone-delete-button'));
    expect(getByTestId('warning-modal')).toBeTruthy();

    await act(() => {
      lastWarningProps.onClose?.();
    });
    rerender(<DeleteAccount />);

    expect(queryByTestId('warning-modal')).toBeNull();
    expect(mockDeleteWallet).not.toHaveBeenCalled();
  });

  it('skips the warning on regtest and opens the confirm modal even with a funded wallet', async () => {
    mockNetwork = mockSparkNetwork.Regtest;
    mockUseSelfCustodialWallet.mockReturnValue({
      wallets: [fundedWallet('btc', 'BTC', 21000), emptyWallet('usd', 'USD')],
    });

    const { getByTestId, queryByTestId } = await render(<DeleteAccount />);
    await fireEvent.press(getByTestId('danger-zone-delete-button'));

    expect(getByTestId('confirm-modal')).toBeTruthy();
    expect(queryByTestId('warning-modal')).toBeNull();
  });

  it('confirm onConfirm calls deleteWallet and closes the modal', async () => {
    mockUseSelfCustodialWallet.mockReturnValue({
      wallets: [emptyWallet('btc', 'BTC'), emptyWallet('usd', 'USD')],
    });

    const { getByTestId, queryByTestId, rerender } = await render(<DeleteAccount />);
    await fireEvent.press(getByTestId('danger-zone-delete-button'));

    await act(async () => {
      await lastConfirmProps.onConfirm?.();
    });
    rerender(<DeleteAccount />);

    expect(mockDeleteWallet).toHaveBeenCalledTimes(1);
    expect(mockDeleteWallet).toHaveBeenCalledWith(TEST_SC_ACCOUNT_ID);
    expect(queryByTestId('confirm-modal')).toBeNull();
  });

  it('does not navigate when deleteWallet reports no outcome', async () => {
    mockUseSelfCustodialWallet.mockReturnValue({
      wallets: [emptyWallet('btc', 'BTC'), emptyWallet('usd', 'USD')],
    });

    const { getByTestId } = await render(<DeleteAccount />);
    await fireEvent.press(getByTestId('danger-zone-delete-button'));
    await act(async () => {
      await lastConfirmProps.onConfirm?.();
    });

    expect(mockNavigateAfterAccountDelete).not.toHaveBeenCalled();
  });

  it('hands the delete outcome to the post-delete navigation', async () => {
    const outcome = 'switched-to-self-custodial';
    mockDeleteWallet.mockResolvedValue(outcome);
    mockUseSelfCustodialWallet.mockReturnValue({
      wallets: [emptyWallet('btc', 'BTC'), emptyWallet('usd', 'USD')],
    });

    const { getByTestId } = await render(<DeleteAccount />);
    await fireEvent.press(getByTestId('danger-zone-delete-button'));
    await act(async () => {
      await lastConfirmProps.onConfirm?.();
    });

    expect(mockNavigateAfterAccountDelete).toHaveBeenCalledTimes(1);
    expect(mockNavigateAfterAccountDelete).toHaveBeenCalledWith(
      expect.objectContaining({ navigate: expect.any(Function) }),
      mockRouteAfterLogout,
      outcome,
    );
  });

  it('ignores the confirm when the active account is not self-custodial', async () => {
    mockActiveAccount = { id: 'custodial-id', type: AccountType.Custodial };
    mockUseSelfCustodialWallet.mockReturnValue({
      wallets: [emptyWallet('btc', 'BTC'), emptyWallet('usd', 'USD')],
    });

    const { getByTestId } = await render(<DeleteAccount />);
    await fireEvent.press(getByTestId('danger-zone-delete-button'));
    await act(async () => {
      await lastConfirmProps.onConfirm?.();
    });

    expect(mockDeleteWallet).not.toHaveBeenCalled();
    // The confirm modal stays open because the early return skips closing it.
    expect(getByTestId('confirm-modal')).toBeTruthy();
  });

  it('closes the confirm modal on cancel without deleting', async () => {
    mockUseSelfCustodialWallet.mockReturnValue({
      wallets: [emptyWallet('btc', 'BTC'), emptyWallet('usd', 'USD')],
    });

    const { getByTestId, queryByTestId } = await render(<DeleteAccount />);
    await fireEvent.press(getByTestId('danger-zone-delete-button'));
    expect(getByTestId('confirm-modal')).toBeTruthy();

    await act(() => {
      lastConfirmProps.onClose?.();
    });

    expect(queryByTestId('confirm-modal')).toBeNull();
    expect(mockDeleteWallet).not.toHaveBeenCalled();
  });

  it('shows the please-wait overlay only while the account is being deleted', async () => {
    mockUseSelfCustodialWallet.mockReturnValue({ wallets: [] });

    const idle = await render(<DeleteAccount />);
    expect(idle.queryByTestId('deleting-overlay')).toBeNull();
    await idle.unmount();

    mockDeleteState = 'deleting';
    const deleting = await render(<DeleteAccount />);
    expect(deleting.getByTestId('deleting-overlay')).toBeTruthy();
    expect(deleting.getByText('Please wait')).toBeTruthy();
  });

  it('renders the danger-zone card with its title and delete button label', async () => {
    mockUseSelfCustodialWallet.mockReturnValue({ wallets: [] });

    const { getByTestId, getByText } = await render(<DeleteAccount />);

    expect(getByTestId('info-card').props.children).toBe('Important');
    expect(getByText('Delete account and data')).toBeTruthy();
  });

  /** A lock the wipe could not take is still owed an answer, so this one may not land on
   *  the screen that opens a new account. */
  it('returns through the gate when the deletion left the lock standing', async () => {
    mockUseSelfCustodialWallet.mockReturnValue({
      wallets: [emptyWallet('btc', 'BTC'), emptyWallet('usd', 'USD')],
    });
    mockDeleteWallet.mockResolvedValue('logged-out-locked');

    const { getByTestId } = await render(<DeleteAccount />);
    await fireEvent.press(getByTestId('danger-zone-delete-button'));

    await act(async () => {
      await lastConfirmProps.onConfirm?.();
    });

    expect(mockRouteAfterLogout).toHaveBeenCalledWith(true);
  });

  /** The lock went with the wallet, so the flag has to come down with it. A relock raised
   *  while the delete was in flight would otherwise stay up with no lock left to answer,
   *  parking every later deep link behind it. */
  it('lowers the lock flag when the deletion took the lock with it', async () => {
    mockUseSelfCustodialWallet.mockReturnValue({
      wallets: [emptyWallet('btc', 'BTC'), emptyWallet('usd', 'USD')],
    });
    mockDeleteWallet.mockResolvedValue('logged-out');

    const { getByTestId } = await render(<DeleteAccount />);
    await fireEvent.press(getByTestId('danger-zone-delete-button'));

    await act(async () => {
      await lastConfirmProps.onConfirm?.();
    });

    expect(mockRouteAfterLogout).toHaveBeenCalledWith(false);
  });
});
