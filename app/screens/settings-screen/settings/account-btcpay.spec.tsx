import theme from '@app/rne-theme/theme';
import { ThemeProvider } from '@rn-vui/themed';
import { act, render } from '@testing-library/react-native';
import type React from 'react';
import { Linking } from 'react-native';

const mockSettingsRow = jest.fn((_props: Record<string, unknown>) => null);
jest.mock('@app/screens/settings-screen/row', () => ({
  get SettingsRow() {
    return mockSettingsRow;
  },
}));

const mockUsePayLinks = jest.fn();
jest.mock('@app/screens/settings-screen/settings/use-pay-links', () => ({
  usePayLinks: () => mockUsePayLinks(),
}));

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({
    LL: { SettingsScreen: { btcpayServer: () => 'BTCPay Server' } },
  }),
}));

import { AccountBtcpay } from '@app/screens/settings-screen/settings/account-btcpay';

const lastRowProps = (): Record<string, unknown> =>
  (mockSettingsRow.mock.calls.at(-1)?.[0] ?? {}) as Record<string, unknown>;

const renderRow = async () =>
  render(
    <ThemeProvider theme={theme}>
      <AccountBtcpay />
    </ThemeProvider>,
  );

describe('AccountBtcpay', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
  });

  it('renders nothing until the account has a username', async () => {
    mockUsePayLinks.mockReturnValue({ username: null, loading: false });

    const { toJSON } = await renderRow();

    expect(toJSON()).toBeNull();
    expect(mockSettingsRow).not.toHaveBeenCalled();
  });

  it('shows the BTCPay row with its icons and opens the plugin page when tapped', async () => {
    mockUsePayLinks.mockReturnValue({ username: 'alice', loading: false });

    await renderRow();

    const props = lastRowProps();
    expect(props.title).toBe('BTCPay Server');
    expect(props.leftBlinkIcon).toBe('btcpay');
    expect(props.loading).toBe(false);
    const rightIcon = props.rightIcon as React.ReactElement<{
      name: string;
      size: number;
      color: string;
    }>;
    // Decorative: the row's title names what it opens.
    expect(rightIcon.props).toEqual({
      accessible: false,
      name: 'arrow-square-out',
      size: 20,
      color: theme.lightColors?.accent,
    });

    await act(() => (props.action as () => void)());

    expect(Linking.openURL).toHaveBeenCalledWith('https://www.blink.sv/en/btcpay-blink-plugin');
  });

  it('passes the pay-links loading state through to the row', async () => {
    mockUsePayLinks.mockReturnValue({ username: 'alice', loading: true });

    await renderRow();

    expect(lastRowProps().loading).toBe(true);
  });
});
