import TypesafeI18n from '@app/i18n/i18n-react';
import { i18nObject } from '@app/i18n/i18n-util';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import theme from '@app/rne-theme/theme';
import { ThemeProvider } from '@rn-vui/themed';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type React from 'react';
import { ActivityIndicator } from 'react-native';

// The gesture-handler ScrollView sets state on a timer after mount, which only adds act() noise here
jest.mock('react-native-gesture-handler', () => ({
  ScrollView: jest.requireActual('react-native').ScrollView,
}));

type ModalProps = {
  children: React.ReactNode;
  isVisible: boolean;
  onBackdropPress: () => void;
  onBackButtonPress: () => void;
};

jest.mock('react-native-modal', () => {
  const ReactNs = jest.requireActual<typeof import('react')>('react');
  const MockModal = ({ children, isVisible, onBackdropPress, onBackButtonPress }: ModalProps) =>
    isVisible
      ? ReactNs.createElement(
          'View',
          { testID: 'modal', onBackdropPress, onBackButtonPress },
          children,
        )
      : null;
  return { __esModule: true, default: MockModal };
});

jest.mock('@app/components/atomic/galoy-icon-button', () => {
  const ReactNs = jest.requireActual<typeof import('react')>('react');
  const RN = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    GaloyIconButton: ({ onPress, name }: { onPress: () => void; name: string }) =>
      ReactNs.createElement(RN.Pressable, { testID: `icon-${name}`, onPress }),
  };
});

const mockUpdateDefaultWallet = jest.fn();
let mockQueryOptions: unknown;
let mockQueryData: unknown;

jest.mock('@app/graphql/generated', () => ({
  ...jest.requireActual('@app/graphql/generated'),
  useAccountUpdateDefaultWalletIdMutation: () => [mockUpdateDefaultWallet],
  useSetDefaultAccountModalQuery: (options: unknown) => {
    mockQueryOptions = options;
    return { data: mockQueryData };
  },
}));

const mockMarkShown = jest.fn();
jest.mock('@app/hooks/use-default-account-modal-shown', () => ({
  useDefaultAccountModalShown: () => ({
    defaultAccountModalShown: false,
    markDefaultAccountModalShown: mockMarkShown,
  }),
}));

const mockReportError = jest.fn();
jest.mock('@app/utils/error-logging', () => ({
  reportError: (...args: unknown[]) => mockReportError(...args),
}));

import {
  SetDefaultAccountModal,
  SetDefaultAccountModalUI,
} from '@app/components/set-default-account-modal';

loadLocale('en');
const LL = i18nObject('en');

const wrap = (ui: React.ReactElement, mode: 'light' | 'dark' = 'light') => (
  <ThemeProvider theme={{ ...theme, mode }}>
    <TypesafeI18n locale="en">{ui}</TypesafeI18n>
  </ThemeProvider>
);

const walletsData = (wallets: { id: string; walletCurrency: string }[]) => ({
  me: {
    id: 'user-1',
    defaultAccount: {
      id: 'account-1',
      defaultWalletId: 'btc-wallet',
      wallets: wallets.map((wallet) => ({ ...wallet, balance: 0 })),
    },
  },
});

const bothWallets = walletsData([
  { id: 'btc-wallet', walletCurrency: 'BTC' },
  { id: 'usd-wallet', walletCurrency: 'USD' },
]);

describe('SetDefaultAccountModalUI', () => {
  const baseProps = { isVisible: true, toggleModal: jest.fn() };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('renders the title, description and both balance options', () => {
    const { getByText } = render(wrap(<SetDefaultAccountModalUI {...baseProps} />));

    expect(getByText(LL.SetAccountModal.title())).toBeTruthy();
    expect(getByText(LL.SetAccountModal.description())).toBeTruthy();
    expect(getByText(LL.SetAccountModal.bitcoinTag())).toBeTruthy();
    expect(getByText(LL.SetAccountModal.stablesatsTag())).toBeTruthy();
  });

  it('renders nothing when not visible', () => {
    const { queryByTestId } = render(
      wrap(<SetDefaultAccountModalUI {...baseProps} isVisible={false} />),
    );

    expect(queryByTestId('modal')).toBeNull();
  });

  it('toggles the modal from the close icon, the backdrop and the back button', () => {
    const { getByTestId } = render(wrap(<SetDefaultAccountModalUI {...baseProps} />));

    fireEvent.press(getByTestId('icon-close'));
    getByTestId('modal').props.onBackdropPress();
    getByTestId('modal').props.onBackButtonPress();

    expect(baseProps.toggleModal).toHaveBeenCalledTimes(3);
  });

  it('calls the matching handler for each balance option', () => {
    const onPressBtcAccount = jest.fn();
    const onPressUsdAccount = jest.fn();
    const { getByText } = render(
      wrap(
        <SetDefaultAccountModalUI
          {...baseProps}
          onPressBtcAccount={onPressBtcAccount}
          onPressUsdAccount={onPressUsdAccount}
        />,
      ),
    );

    fireEvent.press(getByText(LL.SetAccountModal.bitcoinTag()));
    expect(onPressBtcAccount).toHaveBeenCalledTimes(1);
    expect(onPressUsdAccount).not.toHaveBeenCalled();

    fireEvent.press(getByText(LL.SetAccountModal.stablesatsTag()));
    expect(onPressUsdAccount).toHaveBeenCalledTimes(1);
  });

  it('replaces the bitcoin option with a spinner while it is loading', () => {
    const { queryByText, getByText } = render(
      wrap(<SetDefaultAccountModalUI {...baseProps} loadingBtcAccount={true} />),
    );

    expect(queryByText(LL.SetAccountModal.bitcoinTag())).toBeNull();
    expect(getByText(LL.SetAccountModal.stablesatsTag())).toBeTruthy();
    expect(screen.UNSAFE_queryAllByType(ActivityIndicator)).toHaveLength(1);
  });

  it('replaces the dollar option with a spinner while it is loading', () => {
    const { queryByText, getByText } = render(
      wrap(<SetDefaultAccountModalUI {...baseProps} loadingUsdAccount={true} />),
    );

    expect(queryByText(LL.SetAccountModal.stablesatsTag())).toBeNull();
    expect(getByText(LL.SetAccountModal.bitcoinTag())).toBeTruthy();
    expect(screen.UNSAFE_queryAllByType(ActivityIndicator)).toHaveLength(1);
  });

  it('uses a white scroll indicator in dark mode and black in light mode', () => {
    const light = render(wrap(<SetDefaultAccountModalUI {...baseProps} />, 'light'));
    expect(
      light.UNSAFE_root.findAll((node) => node.props.indicatorStyle === 'black').length,
    ).toBeGreaterThan(0);
    light.unmount();

    const dark = render(wrap(<SetDefaultAccountModalUI {...baseProps} />, 'dark'));
    expect(
      dark.UNSAFE_root.findAll((node) => node.props.indicatorStyle === 'white').length,
    ).toBeGreaterThan(0);
  });
});

describe('SetDefaultAccountModal', () => {
  const toggleModal = jest.fn();

  const renderModal = () =>
    render(wrap(<SetDefaultAccountModal isVisible={true} toggleModal={toggleModal} />));

  beforeEach(() => {
    jest.clearAllMocks();
    mockQueryData = bothWallets;
    mockQueryOptions = undefined;
    mockUpdateDefaultWallet.mockResolvedValue({ data: {} });
  });

  it('reads the wallets from the cache only', () => {
    renderModal();

    expect(mockQueryOptions).toEqual({ fetchPolicy: 'cache-only' });
  });

  it('sets the BTC wallet as default, marks the modal shown and closes', async () => {
    const { getByText } = renderModal();

    await act(async () => {
      fireEvent.press(getByText(LL.SetAccountModal.bitcoinTag()));
    });

    expect(mockUpdateDefaultWallet).toHaveBeenCalledWith({
      variables: { input: { walletId: 'btc-wallet' } },
    });
    expect(mockMarkShown).toHaveBeenCalledTimes(1);
    expect(toggleModal).toHaveBeenCalledTimes(1);
    expect(getByText(LL.SetAccountModal.bitcoinTag())).toBeTruthy();
  });

  it('sets the USD wallet as default, marks the modal shown and closes', async () => {
    const { getByText } = renderModal();

    await act(async () => {
      fireEvent.press(getByText(LL.SetAccountModal.stablesatsTag()));
    });

    expect(mockUpdateDefaultWallet).toHaveBeenCalledWith({
      variables: { input: { walletId: 'usd-wallet' } },
    });
    expect(mockMarkShown).toHaveBeenCalledTimes(1);
    expect(toggleModal).toHaveBeenCalledTimes(1);
    expect(getByText(LL.SetAccountModal.stablesatsTag())).toBeTruthy();
  });

  it('shows a spinner on the pressed option while the mutation is pending', async () => {
    let resolveMutation: (value: unknown) => void = () => {};
    mockUpdateDefaultWallet.mockReturnValue(
      new Promise((resolve) => {
        resolveMutation = resolve;
      }),
    );
    const { getByText, queryByText } = renderModal();

    await act(async () => {
      fireEvent.press(getByText(LL.SetAccountModal.stablesatsTag()));
    });

    expect(queryByText(LL.SetAccountModal.stablesatsTag())).toBeNull();
    expect(screen.UNSAFE_queryAllByType(ActivityIndicator)).toHaveLength(1);
    expect(toggleModal).not.toHaveBeenCalled();

    await act(async () => {
      resolveMutation({ data: {} });
    });

    expect(getByText(LL.SetAccountModal.stablesatsTag())).toBeTruthy();
    expect(toggleModal).toHaveBeenCalledTimes(1);
  });

  it('reports a failed BTC update and still closes as acknowledged', async () => {
    const failure = new Error('network down');
    mockUpdateDefaultWallet.mockRejectedValue(failure);
    const { getByText } = renderModal();

    await act(async () => {
      fireEvent.press(getByText(LL.SetAccountModal.bitcoinTag()));
    });

    expect(mockReportError).toHaveBeenCalledWith('set-default-account-modal', failure);
    expect(mockMarkShown).toHaveBeenCalledTimes(1);
    expect(toggleModal).toHaveBeenCalledTimes(1);
  });

  it('reports a failed USD update and still closes as acknowledged', async () => {
    const failure = new Error('network down');
    mockUpdateDefaultWallet.mockRejectedValue(failure);
    const { getByText } = renderModal();

    await act(async () => {
      fireEvent.press(getByText(LL.SetAccountModal.stablesatsTag()));
    });

    expect(mockReportError).toHaveBeenCalledWith('set-default-account-modal', failure);
    expect(mockMarkShown).toHaveBeenCalledTimes(1);
    expect(toggleModal).toHaveBeenCalledTimes(1);
  });

  it('skips the mutation but still closes when the cache has no wallets', async () => {
    mockQueryData = undefined;
    const { getByText } = renderModal();

    await act(async () => {
      fireEvent.press(getByText(LL.SetAccountModal.bitcoinTag()));
    });
    await act(async () => {
      fireEvent.press(getByText(LL.SetAccountModal.stablesatsTag()));
    });

    expect(mockUpdateDefaultWallet).not.toHaveBeenCalled();
    expect(mockMarkShown).toHaveBeenCalledTimes(2);
    expect(toggleModal).toHaveBeenCalledTimes(2);
  });

  it('only updates the wallet that exists in the cache', async () => {
    mockQueryData = walletsData([{ id: 'btc-wallet', walletCurrency: 'BTC' }]);
    const { getByText } = renderModal();

    await act(async () => {
      fireEvent.press(getByText(LL.SetAccountModal.stablesatsTag()));
    });
    expect(mockUpdateDefaultWallet).not.toHaveBeenCalled();

    await act(async () => {
      fireEvent.press(getByText(LL.SetAccountModal.bitcoinTag()));
    });
    expect(mockUpdateDefaultWallet).toHaveBeenCalledWith({
      variables: { input: { walletId: 'btc-wallet' } },
    });
  });
});
