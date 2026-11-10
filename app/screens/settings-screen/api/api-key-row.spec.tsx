import { Scope } from '@app/graphql/generated';
import TypesafeI18n from '@app/i18n/i18n-react';
import { i18nObject } from '@app/i18n/i18n-util';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import { dark, light } from '@app/rne-theme/colors';
import { ApiKeyRow } from '@app/screens/settings-screen/api/api-key-row';
import type { ApiKeyItem } from '@app/screens/settings-screen/api/use-api-keys';
import { createTheme, ThemeProvider } from '@rn-vui/themed';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

loadLocale('en');
const LL = i18nObject('en');

const theme = createTheme({ lightColors: light, darkColors: dark, mode: 'light' });

const EXPIRES_AT = 1897776000;
const expiryDate = new Date(EXPIRES_AT * 1000).toLocaleDateString();

const makeApiKey = (overrides: Partial<ApiKeyItem> = {}): ApiKeyItem => ({
  __typename: 'ApiKey',
  id: 'key-1',
  name: 'BTCPay',
  createdAt: 1700000000,
  revoked: false,
  expired: false,
  lastUsedAt: null,
  expiresAt: null,
  scopes: [Scope.Read, Scope.Receive],
  readOnly: false,
  ...overrides,
});

const renderRow = async (apiKey: ApiKeyItem, onRevoke = jest.fn()) =>
  render(
    <ThemeProvider theme={theme}>
      <TypesafeI18n locale="en">
        <ApiKeyRow apiKey={apiKey} onRevoke={onRevoke} />
      </TypesafeI18n>
    </ThemeProvider>,
  );

/** Inactive keys sit in their own collapsed section now, so their rows are not dimmed. */
const isDimmed = () => {
  let node = screen.getByTestId('BTCPay').parent;
  while (node) {
    if (StyleSheet.flatten(node.props.style)?.opacity === 0.5) return true;
    node = node.parent;
  }
  return false;
};

describe('ApiKeyRow', () => {
  it("shows scopes and 'never expires' for an active key without expiry", async () => {
    await renderRow(makeApiKey());

    expect(screen.getByText('BTCPay')).toBeTruthy();
    expect(
      screen.getByText(
        `${LL.ApiScreen.scopeRead()}, ${LL.ApiScreen.scopeReceive()} · ${LL.ApiScreen.neverExpires()}`,
      ),
    ).toBeTruthy();
    expect(isDimmed()).toBe(false);
  });

  it('shows the expiry date for an active key that expires', async () => {
    await renderRow(makeApiKey({ expiresAt: EXPIRES_AT, scopes: [Scope.Write] }));

    expect(
      screen.getByText(
        `${LL.ApiScreen.scopeWrite()} · ${LL.ApiScreen.expiresOn({ date: expiryDate })}`,
      ),
    ).toBeTruthy();
  });

  it('passes the key to onRevoke when the close icon is pressed', async () => {
    const onRevoke = jest.fn();
    const apiKey = makeApiKey();
    await renderRow(apiKey, onRevoke);

    await fireEvent.press(screen.getByTestId('BTCPay-right'));

    expect(onRevoke).toHaveBeenCalledWith(apiKey);
  });

  it('labels a revoked key revoked, undimmed, and offers no revoke action', async () => {
    const onRevoke = jest.fn();
    await renderRow(makeApiKey({ revoked: true, expiresAt: EXPIRES_AT }), onRevoke);

    expect(
      screen.getByText(
        `${LL.ApiScreen.scopeRead()}, ${LL.ApiScreen.scopeReceive()} · ${LL.ApiScreen.revoked()}`,
      ),
    ).toBeTruthy();
    expect(isDimmed()).toBe(false);

    await fireEvent.press(screen.getByTestId('BTCPay-right'));
    expect(onRevoke).not.toHaveBeenCalled();
  });

  it('labels an expired key with its expiry date, undimmed', async () => {
    await renderRow(makeApiKey({ expired: true, expiresAt: EXPIRES_AT }));

    expect(
      screen.getByText(
        `${LL.ApiScreen.scopeRead()}, ${LL.ApiScreen.scopeReceive()} · ${LL.ApiScreen.expired({ date: expiryDate })}`,
      ),
    ).toBeTruthy();
    expect(isDimmed()).toBe(false);
  });

  it('labels an expired key without a date when expiresAt is missing', async () => {
    await renderRow(makeApiKey({ expired: true, expiresAt: null }));

    expect(
      screen.getByText(
        `${LL.ApiScreen.scopeRead()}, ${LL.ApiScreen.scopeReceive()} · ${LL.ApiScreen.expiredNoDate()}`,
      ),
    ).toBeTruthy();
  });
});
