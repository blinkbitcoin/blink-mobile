import { AccountType } from '@app/types/wallet';
import { it } from '@jest/globals';
import { act, render } from '@testing-library/react-native';
import { Linking } from 'react-native';

const mockSettingsRow = jest.fn((_props: Record<string, unknown>) => null);
jest.mock('@app/screens/settings-screen/row', () => ({
  get SettingsRow() {
    return mockSettingsRow;
  },
}));

jest.mock('@app/components/atomic/blink-icon', () => ({
  BlinkIcon: () => null,
}));

jest.mock('phosphor-react-native', () => ({
  QrCodeIcon: () => null,
}));

const mockUseAccountRegistry = jest.fn();
jest.mock('@app/hooks/use-account-registry', () => ({
  useAccountRegistry: () => mockUseAccountRegistry(),
}));

const mockUseSelfCustodialWallet = jest.fn();
jest.mock('@app/self-custodial/providers/wallet', () => ({
  useSelfCustodialWallet: () => mockUseSelfCustodialWallet(),
}));

jest.mock('@app/graphql/is-authed-context', () => ({ useIsAuthed: () => true }));
const mockSettingsScreenQuery = jest.fn();
jest.mock('@app/graphql/generated', () => ({
  useSettingsScreenQuery: () => mockSettingsScreenQuery(),
}));

const mockUseEffectiveDisplayCurrency = jest.fn();
jest.mock('@app/hooks/use-effective-display-currency', () => ({
  useEffectiveDisplayCurrency: () => mockUseEffectiveDisplayCurrency(),
}));

jest.mock('@rn-vui/themed', () => ({
  useTheme: () => ({ theme: { colors: { accent: '#fc5805', textOnBackground: '#000' } } }),
}));

// The labels come from the real English source rather than literals so the mock
// cannot drift away from the copy the rows actually render.
jest.mock('@app/i18n/i18n-react', () => {
  const { SettingsScreen } = jest.requireActual('@app/i18n/en').default;
  return {
    useI18nContext: () => ({
      LL: {
        SettingsScreen: {
          pos: () => SettingsScreen.pos,
          staticQr: () => SettingsScreen.staticQr,
          donationButton: () => SettingsScreen.donationButton,
          btcpayServer: () => SettingsScreen.btcpayServer,
          woocommerce: () => SettingsScreen.woocommerce,
        },
      },
    }),
  };
});

import { AccountBtcpay } from '@app/screens/settings-screen/settings/account-btcpay';
import { AccountDonationButton } from '@app/screens/settings-screen/settings/account-donation-button';
import { AccountPOS } from '@app/screens/settings-screen/settings/account-pos';
import { AccountStaticQR } from '@app/screens/settings-screen/settings/account-static-qr';
import { AccountWoocommerce } from '@app/screens/settings-screen/settings/account-woocommerce';

const lastRowProps = (): Record<string, unknown> =>
  (mockSettingsRow.mock.calls.at(-1)?.[0] ?? {}) as Record<string, unknown>;

const pressRow = async () => act(() => (lastRowProps().action as () => void)());

const asCustodial = () => {
  mockUseAccountRegistry.mockReturnValue({
    activeAccount: { id: 'cust-1', type: AccountType.Custodial },
    selfCustodialEntries: [],
  });
  mockSettingsScreenQuery.mockReturnValue({
    data: { me: { username: 'bob' } },
    loading: false,
  });
};

const asSelfCustodial = () => {
  mockUseAccountRegistry.mockReturnValue({
    activeAccount: { id: 'sc-1', type: AccountType.SelfCustodial },
    selfCustodialEntries: [],
  });
  mockUseSelfCustodialWallet.mockReturnValue({
    lightningAddress: 'alice@staging.blink.sv',
  });
};

describe('ways to get paid rows', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    mockSettingsScreenQuery.mockReturnValue({ data: undefined, loading: false });
    mockUseSelfCustodialWallet.mockReturnValue({ lightningAddress: null });
    mockUseEffectiveDisplayCurrency.mockReturnValue({
      displayCurrency: 'EUR',
      loading: false,
    });
  });

  // The POS and its printable QR are served by the terminal for custodial accounts
  // too, not by the blink instance pay-server they used to be built from.
  describe('custodial links use the terminal and the account username', () => {
    beforeEach(asCustodial);

    it('POS', async () => {
      await render(<AccountPOS />);
      await pressRow();
      expect(Linking.openURL).toHaveBeenCalledWith('https://terminal.blinkbtc.com/bob?display=EUR');
    });

    it('printable QR', async () => {
      await render(<AccountStaticQR />);
      await pressRow();
      expect(Linking.openURL).toHaveBeenCalledWith('https://terminal.blinkbtc.com/bob/print');
    });

    it('donation button', async () => {
      await render(<AccountDonationButton />);
      await pressRow();
      expect(Linking.openURL).toHaveBeenCalledWith('https://donation-button.blink.sv/bob');
    });

    it('donation button row is labelled with the donate copy', async () => {
      await render(<AccountDonationButton />);
      expect(lastRowProps().title).toBe('Donate Button');
    });
  });

  describe('self-custodial links use the terminal and the lightning address username', () => {
    beforeEach(asSelfCustodial);

    it('POS', async () => {
      await render(<AccountPOS />);
      await pressRow();
      expect(Linking.openURL).toHaveBeenCalledWith(
        'https://terminal.blinkbtc.com/alice?display=EUR',
      );
    });

    it('printable QR', async () => {
      await render(<AccountStaticQR />);
      await pressRow();
      expect(Linking.openURL).toHaveBeenCalledWith('https://terminal.blinkbtc.com/alice/print');
    });

    it('donation button', async () => {
      await render(<AccountDonationButton />);
      await pressRow();
      expect(Linking.openURL).toHaveBeenCalledWith('https://donation-button.blink.sv/alice');
    });

    it('does not fall back to the custodial username when no address is registered', async () => {
      mockUseSelfCustodialWallet.mockReturnValue({ lightningAddress: null });
      mockSettingsScreenQuery.mockReturnValue({
        data: { me: { username: 'bob' } },
        loading: false,
      });

      await render(
        <>
          <AccountPOS />
          <AccountStaticQR />
          <AccountDonationButton />
        </>,
      );

      expect(mockSettingsRow).not.toHaveBeenCalled();
    });
  });

  // The terminal defaults to USD, so the POS link carries the display currency the
  // merchant already picked in the app. Until it is known the row stays in its
  // loading state rather than opening a link built from the USD fallback.
  describe('the POS link waits for the display currency', () => {
    beforeEach(asCustodial);

    it('keeps the row loading while the currency is resolving', async () => {
      mockUseEffectiveDisplayCurrency.mockReturnValue({
        displayCurrency: 'USD',
        loading: true,
      });

      await render(<AccountPOS />);

      expect(lastRowProps().loading).toBe(true);
    });

    // A guard against the gate spreading: the printable QR link has no currency in it,
    // so it has no reason to wait for one.
    it('leaves the printable QR row tappable meanwhile', async () => {
      mockUseEffectiveDisplayCurrency.mockReturnValue({
        displayCurrency: 'USD',
        loading: true,
      });

      await render(<AccountStaticQR />);

      expect(lastRowProps().loading).toBe(false);
    });
  });

  describe('plugin rows open a static page in both modes', () => {
    it.each([
      {
        name: 'BTCPay Server',
        make: () => <AccountBtcpay />,
        url: 'https://www.blink.sv/en/btcpay-blink-plugin',
      },
      {
        name: 'Woocommerce',
        make: () => <AccountWoocommerce />,
        url: 'https://www.blink.sv/en/woocommerce',
      },
    ])('$name', async ({ make, url }) => {
      asCustodial();
      await render(make());
      await pressRow();
      expect(Linking.openURL).toHaveBeenCalledWith(url);

      jest.clearAllMocks();
      jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);

      asSelfCustodial();
      await render(make());
      await pressRow();
      expect(Linking.openURL).toHaveBeenCalledWith(url);
    });

    it.each([
      { name: 'BTCPay Server', make: () => <AccountBtcpay /> },
      { name: 'Woocommerce', make: () => <AccountWoocommerce /> },
    ])('$name stays hidden until the account has a username', async ({ make }) => {
      mockUseAccountRegistry.mockReturnValue({
        activeAccount: { id: 'cust-1', type: AccountType.Custodial },
        selfCustodialEntries: [],
      });
      mockSettingsScreenQuery.mockReturnValue({
        data: { me: { username: null } },
        loading: false,
      });

      await render(make());

      expect(mockSettingsRow).not.toHaveBeenCalled();
    });
  });
});
