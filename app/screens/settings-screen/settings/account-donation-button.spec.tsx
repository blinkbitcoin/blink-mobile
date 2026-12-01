import theme from '@app/rne-theme/theme';
import { SettingsRow } from '@app/screens/settings-screen/row';
import { AccountDonationButton } from '@app/screens/settings-screen/settings/account-donation-button';
import { ThemeProvider } from '@rn-vui/themed';
import { render } from '@testing-library/react-native';
import { Linking } from 'react-native';

const mockUsePayLinks = jest.fn();

jest.mock('@app/screens/settings-screen/row', () => ({
  SettingsRow: jest.fn(() => null),
}));

jest.mock('@app/screens/settings-screen/settings/use-pay-links', () => ({
  usePayLinks: () => mockUsePayLinks(),
}));

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({
    LL: { SettingsScreen: { donationButton: () => 'Donate Button' } },
  }),
}));

const rowMock = SettingsRow as unknown as jest.Mock;
const readRowProps = () => rowMock.mock.calls[0][0];

const renderRow = async () =>
  render(
    <ThemeProvider theme={theme}>
      <AccountDonationButton />
    </ThemeProvider>,
  );

describe('AccountDonationButton', () => {
  let openUrl: jest.SpyInstance;

  beforeEach(() => {
    jest.clearAllMocks();
    openUrl = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    mockUsePayLinks.mockReturnValue({ username: 'alice', loading: false });
  });

  afterEach(() => {
    openUrl.mockRestore();
  });

  it('renders nothing while there is no username', async () => {
    mockUsePayLinks.mockReturnValue({ username: null, loading: false });

    await renderRow();

    expect(rowMock).not.toHaveBeenCalled();
  });

  it('renders the donation row with an external-link icon', async () => {
    await renderRow();

    const props = readRowProps();
    expect(props).toEqual(
      expect.objectContaining({
        loading: false,
        title: 'Donate Button',
        leftGaloyIcon: 'donation-button',
      }),
    );
    expect(props.rightIcon.props).toEqual(
      expect.objectContaining({ name: 'arrow-square-out', size: 20 }),
    );
  });

  it('passes the pay-links loading state through to the row', async () => {
    mockUsePayLinks.mockReturnValue({ username: 'alice', loading: true });

    await renderRow();

    expect(readRowProps().loading).toBe(true);
  });

  it('opens the donation button page for the username when pressed', async () => {
    await renderRow();

    readRowProps().action();

    expect(openUrl).toHaveBeenCalledWith('https://donation-button.blink.sv/alice');
  });
});
