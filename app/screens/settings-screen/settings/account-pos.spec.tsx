import theme from '@app/rne-theme/theme';
import { SettingsRow } from '@app/screens/settings-screen/row';
import { AccountPOS } from '@app/screens/settings-screen/settings/account-pos';
import { ThemeProvider } from '@rn-vui/themed';
import { render } from '@testing-library/react-native';
import { Linking } from 'react-native';

const mockUsePayLinks = jest.fn();
const mockUseDisplayCurrency = jest.fn();

jest.mock('@app/screens/settings-screen/row', () => ({
  SettingsRow: jest.fn(() => null),
}));

jest.mock('@app/screens/settings-screen/settings/use-pay-links', () => ({
  usePayLinks: () => mockUsePayLinks(),
}));

jest.mock('@app/hooks/use-effective-display-currency', () => ({
  useEffectiveDisplayCurrency: () => mockUseDisplayCurrency(),
}));

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({
    LL: { SettingsScreen: { pos: () => 'Point of Sale' } },
  }),
}));

const rowMock = SettingsRow as unknown as jest.Mock;
const readRowProps = () => rowMock.mock.calls[0][0];

const renderRow = () =>
  render(
    <ThemeProvider theme={theme}>
      <AccountPOS />
    </ThemeProvider>,
  );

describe('AccountPOS', () => {
  let openUrl: jest.SpyInstance;

  beforeEach(() => {
    jest.clearAllMocks();
    openUrl = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    mockUsePayLinks.mockReturnValue({ username: 'alice', loading: false });
    mockUseDisplayCurrency.mockReturnValue({ displayCurrency: 'EUR', loading: false });
  });

  afterEach(() => {
    openUrl.mockRestore();
  });

  it('renders nothing while there is no username', () => {
    mockUsePayLinks.mockReturnValue({ username: null, loading: false });

    renderRow();

    expect(rowMock).not.toHaveBeenCalled();
  });

  it('renders the point of sale row with an external-link icon', () => {
    renderRow();

    const props = readRowProps();
    expect(props).toEqual(
      expect.objectContaining({
        loading: false,
        title: 'Point of Sale',
        subtitleShorter: false,
        leftGaloyIcon: 'calculator',
      }),
    );
    expect(props.rightIcon.props).toEqual(
      expect.objectContaining({ name: 'arrow-square-out', size: 20 }),
    );
  });

  it('shows the loader while the username is loading', () => {
    mockUsePayLinks.mockReturnValue({ username: 'alice', loading: true });

    renderRow();

    expect(readRowProps().loading).toBe(true);
  });

  it('shows the loader while the display currency is loading', () => {
    mockUseDisplayCurrency.mockReturnValue({ displayCurrency: 'USD', loading: true });

    renderRow();

    expect(readRowProps().loading).toBe(true);
  });

  it('shortens the subtitle only for usernames longer than 22 characters', () => {
    mockUsePayLinks.mockReturnValue({ username: 'a'.repeat(22), loading: false });
    renderRow();
    expect(readRowProps().subtitleShorter).toBe(false);

    rowMock.mockClear();
    mockUsePayLinks.mockReturnValue({ username: 'a'.repeat(23), loading: false });
    renderRow();
    expect(readRowProps().subtitleShorter).toBe(true);
  });

  it('opens the terminal for the username priced in the display currency', () => {
    renderRow();

    readRowProps().action();

    expect(openUrl).toHaveBeenCalledWith('https://terminal.blinkbtc.com/alice?display=EUR');
  });
});
