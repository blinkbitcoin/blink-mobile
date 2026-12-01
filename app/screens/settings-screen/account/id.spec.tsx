import TypesafeI18n from '@app/i18n/i18n-react';
import { i18nObject } from '@app/i18n/i18n-util';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import theme from '@app/rne-theme/theme';
import { AccountId } from '@app/screens/settings-screen/account/id';
import { AccountType } from '@app/types/wallet';
import { ThemeProvider } from '@rn-vui/themed';
import { fireEvent, render, screen } from '@testing-library/react-native';

const mockUseSettingsScreenQuery = jest.fn();
const mockUseSelfCustodialAccountInfo = jest.fn();
const mockCopyToClipboard = jest.fn();
let mockActiveAccount: { id: string; type: AccountType } | undefined;

jest.mock('@app/graphql/generated', () => ({
  ...jest.requireActual('@app/graphql/generated'),
  useSettingsScreenQuery: (options: unknown) => mockUseSettingsScreenQuery(options),
}));

jest.mock('@app/hooks/use-account-registry', () => ({
  useAccountRegistry: () => ({ activeAccount: mockActiveAccount }),
}));

jest.mock('@app/self-custodial/hooks/use-self-custodial-account-info', () => ({
  useSelfCustodialAccountInfo: () => mockUseSelfCustodialAccountInfo(),
}));

jest.mock('@app/hooks', () => ({
  useClipboard: () => ({ copyToClipboard: mockCopyToClipboard }),
}));

const MASK = '•'.repeat(20);

const renderAccountId = async () =>
  render(
    <ThemeProvider theme={theme}>
      <TypesafeI18n locale="en">
        <AccountId />
      </TypesafeI18n>
    </ThemeProvider>,
  );

describe('AccountId', () => {
  let LL: ReturnType<typeof i18nObject>;

  beforeEach(() => {
    loadLocale('en');
    LL = i18nObject('en');
    jest.clearAllMocks();
    mockActiveAccount = { id: 'custodial-1', type: AccountType.Custodial };
    mockUseSettingsScreenQuery.mockReturnValue({
      data: { me: { defaultAccount: { id: 'account-abcdef123456' } } },
      loading: false,
    });
    mockUseSelfCustodialAccountInfo.mockReturnValue({
      identityPubkey: '02deadbeefcafe',
      loading: false,
    });
  });

  describe('custodial account', () => {
    it('shows the masked account id with its last six characters upper-cased', async () => {
      await renderAccountId();

      expect(screen.getByText(LL.AccountScreen.accountId())).toBeTruthy();
      expect(screen.getByText(`${MASK} 123456`)).toBeTruthy();
      expect(mockUseSettingsScreenQuery).toHaveBeenCalledWith({ skip: false });
    });

    it('upper-cases letters in the visible tail', async () => {
      mockUseSettingsScreenQuery.mockReturnValue({
        data: { me: { defaultAccount: { id: 'account-00abcdef' } } },
        loading: false,
      });

      await renderAccountId();

      expect(screen.getByText(`${MASK} ABCDEF`)).toBeTruthy();
    });

    it('copies the full account id with the custodial message', async () => {
      await renderAccountId();

      await fireEvent.press(screen.getByTestId(`${MASK} 123456-right`));

      expect(mockCopyToClipboard).toHaveBeenCalledWith({
        content: 'account-abcdef123456',
        message: LL.AccountScreen.copiedAccountId(),
      });
    });

    it('renders nothing once loaded without an account id', async () => {
      mockUseSettingsScreenQuery.mockReturnValue({ data: undefined, loading: false });

      await renderAccountId();

      expect(screen.queryByText(LL.AccountScreen.accountId())).toBeNull();
      expect(screen.toJSON()).toBeNull();
    });

    it('renders a loading row while the query is in flight', async () => {
      mockUseSettingsScreenQuery.mockReturnValue({ data: undefined, loading: true });

      await renderAccountId();

      expect(screen.getByText(LL.AccountScreen.accountId())).toBeTruthy();
      expect(screen.queryByText(new RegExp(MASK))).toBeNull();
    });

    it('treats a missing active account as custodial', async () => {
      mockActiveAccount = undefined;

      await renderAccountId();

      expect(mockUseSettingsScreenQuery).toHaveBeenCalledWith({ skip: false });
      expect(screen.getByText(`${MASK} 123456`)).toBeTruthy();
    });
  });

  describe('self-custodial account', () => {
    beforeEach(() => {
      mockActiveAccount = { id: 'sc-1', type: AccountType.SelfCustodial };
    });

    it('skips the custodial query and shows the masked public key', async () => {
      await renderAccountId();

      expect(mockUseSettingsScreenQuery).toHaveBeenCalledWith({ skip: true });
      expect(screen.getByText(LL.AccountScreen.publicKey())).toBeTruthy();
      expect(screen.getByText(`${MASK} EFCAFE`)).toBeTruthy();
    });

    it('copies the full public key with the self-custodial message', async () => {
      await renderAccountId();

      await fireEvent.press(screen.getByTestId(`${MASK} EFCAFE-right`));

      expect(mockCopyToClipboard).toHaveBeenCalledWith({
        content: '02deadbeefcafe',
        message: LL.AccountScreen.copiedPublicKey(),
      });
    });

    it('uses the self-custodial loading state, ignoring the custodial one', async () => {
      mockUseSettingsScreenQuery.mockReturnValue({ data: undefined, loading: false });
      mockUseSelfCustodialAccountInfo.mockReturnValue({
        identityPubkey: '',
        loading: true,
      });

      await renderAccountId();

      expect(screen.getByText(LL.AccountScreen.publicKey())).toBeTruthy();
      expect(screen.queryByText(new RegExp(MASK))).toBeNull();
    });

    it('renders nothing once loaded without a public key', async () => {
      mockUseSelfCustodialAccountInfo.mockReturnValue({
        identityPubkey: '',
        loading: false,
      });

      await renderAccountId();

      expect(screen.toJSON()).toBeNull();
    });
  });
});
