import { Scope } from '@app/graphql/generated';
import TypesafeI18n from '@app/i18n/i18n-react';
import { i18nObject } from '@app/i18n/i18n-util';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import { dark, light } from '@app/rne-theme/colors';
import { RevokeApiKeyModal } from '@app/screens/settings-screen/api/revoke-api-key-modal';
import type { ApiKeyItem } from '@app/screens/settings-screen/api/use-api-keys';
import { createTheme, ThemeProvider } from '@rn-vui/themed';
import { render, screen } from '@testing-library/react-native';
import type React from 'react';

/** The modal's own rendering is CustomModal's to test; this records what it is handed and
 *  shows the body, so the name in it can be read. */
const mockCustomModal = jest.fn();
jest.mock('@app/components/custom-modal/custom-modal', () => {
  const { View } = jest.requireActual('react-native');
  return {
    __esModule: true,
    default: (props: { body: React.ReactNode }) => {
      mockCustomModal(props);
      return <View>{props.body}</View>;
    },
  };
});

loadLocale('en');
const LL = i18nObject('en');

const theme = createTheme({ lightColors: light, darkColors: dark, mode: 'light' });

const apiKey: ApiKeyItem = {
  __typename: 'ApiKey',
  id: 'key-1',
  name: 'BTCPay',
  createdAt: 1700000000,
  revoked: false,
  expired: false,
  lastUsedAt: null,
  expiresAt: null,
  scopes: [Scope.Read],
  readOnly: false,
};

type Props = React.ComponentProps<typeof RevokeApiKeyModal>;

const tree = (props: Partial<Props> = {}) => (
  <ThemeProvider theme={theme}>
    <TypesafeI18n locale="en">
      <RevokeApiKeyModal
        apiKey={apiKey}
        revoking={false}
        onClose={jest.fn()}
        onRevoke={jest.fn()}
        {...props}
      />
    </TypesafeI18n>
  </ThemeProvider>
);

const modalProps = () => mockCustomModal.mock.lastCall?.[0];

describe('RevokeApiKeyModal', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('asks about the key by name, with going back as the primary action', async () => {
    const onClose = jest.fn();
    await render(tree({ onClose }));

    expect(modalProps()).toEqual(
      expect.objectContaining({
        isVisible: true,
        dismissable: true,
        title: LL.ApiScreen.revokeTitle(),
        primaryButtonTitle: LL.ApiScreen.revokeGoBack(),
        primaryButtonOnPress: onClose,
        primaryButtonDisabled: false,
        secondaryButtonTitle: LL.ApiScreen.revoke(),
        secondaryButtonLoading: false,
        closeIconButtonAccessibilityLabel: LL.common.close(),
      }),
    );
    expect(screen.getByText(LL.ApiScreen.revokeBody({ name: 'BTCPay' }))).toBeTruthy();
  });

  it('hands the key to onRevoke when revoking is confirmed', async () => {
    const onRevoke = jest.fn();
    await render(tree({ onRevoke }));

    modalProps().secondaryButtonOnPress();

    expect(onRevoke).toHaveBeenCalledWith(apiKey);
  });

  it('is hidden, and revokes nothing, without a key', async () => {
    const onRevoke = jest.fn();
    await render(tree({ apiKey: null, onRevoke }));

    expect(modalProps().isVisible).toBe(false);
    modalProps().secondaryButtonOnPress();
    expect(onRevoke).not.toHaveBeenCalled();
    expect(screen.getByText(LL.ApiScreen.revokeBody({ name: '' }))).toBeTruthy();
  });

  it('cannot be closed or gone back from while a revoke is in flight', async () => {
    await render(tree({ revoking: true }));

    expect(modalProps()).toEqual(
      expect.objectContaining({
        dismissable: false,
        primaryButtonDisabled: true,
        secondaryButtonLoading: true,
      }),
    );
  });

  it('keeps the name on screen while it fades out after the key is cleared', async () => {
    await render(tree());
    await screen.rerender(tree({ apiKey: null }));

    expect(modalProps().isVisible).toBe(false);
    expect(screen.getByText(LL.ApiScreen.revokeBody({ name: 'BTCPay' }))).toBeTruthy();
  });
});
