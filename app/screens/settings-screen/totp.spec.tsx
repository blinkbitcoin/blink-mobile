import TypesafeI18n from '@app/i18n/i18n-react';
import { i18nObject } from '@app/i18n/i18n-util';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import theme from '@app/rne-theme/theme';
import { TotpSetting } from '@app/screens/settings-screen/totp';
import { AccountType } from '@app/types/wallet';
import { ThemeProvider } from '@rn-vui/themed';
import { act, fireEvent, render } from '@testing-library/react-native';
import { Alert, type AlertButton } from 'react-native';

const mockNavigate = jest.fn();

/** The spinner, or null: the jest preset mocks ActivityIndicator as an
 *  "ActivityIndicator" host element. */
const queryActivityIndicator = (view: Awaited<ReturnType<typeof render>>) => {
  const spinners = view.container.queryAll((node) => node.type === 'ActivityIndicator');
  if (spinners.length > 1) throw new Error(`found ${spinners.length} ActivityIndicators`);
  return spinners[0] ?? null;
};
const mockActiveAccount = jest.fn();
const mockSettingsQuery = jest.fn();
const mockRefetch = jest.fn();
const mockTotpDelete = jest.fn();

jest.mock('@app/graphql/generated', () => ({
  useSettingsScreenQuery: (options: unknown) => mockSettingsQuery(options),
  useUserTotpDeleteMutation: () => [mockTotpDelete],
}));

jest.mock('@app/hooks/use-account-registry', () => ({
  useAccountRegistry: () => ({ activeAccount: mockActiveAccount() }),
}));

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate }),
}));

/** Stands in for the icon button so the delete control can be found by testID. */
jest.mock('@app/components/atomic/blink-icon-button', () => {
  const { Pressable } = jest.requireActual<typeof import('react-native')>('react-native');
  const ReactActual = jest.requireActual<typeof import('react')>('react');
  return {
    BlinkIconButton: ({ name, onPress }: { name: string; onPress: () => void }) =>
      ReactActual.createElement(Pressable, { testID: `icon-button-${name}`, onPress }),
  };
});

loadLocale('en');
const LL = i18nObject('en');

const renderTotp = async () =>
  render(
    <ThemeProvider theme={theme}>
      <TypesafeI18n locale="en">
        <TotpSetting />
      </TypesafeI18n>
    </ThemeProvider>,
  );

const setQuery = ({
  totpEnabled,
  loading = false,
}: {
  totpEnabled?: boolean | null;
  loading?: boolean;
}) =>
  mockSettingsQuery.mockReturnValue({
    data: totpEnabled === undefined ? undefined : { me: { totpEnabled } },
    loading,
    refetch: mockRefetch,
  });

const alertButtons = (callIndex = 0): AlertButton[] =>
  jest.mocked(Alert.alert).mock.calls[callIndex][2] as AlertButton[];

const pressAlertButton = async (label: string) => {
  const button = alertButtons().find(({ text }) => text === label);
  await act(async () => {
    await button?.onPress?.();
  });
};

describe('TotpSetting', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    jest.spyOn(console, 'log').mockImplementation(() => {});
    mockActiveAccount.mockReturnValue({ type: AccountType.Custodial });
    mockRefetch.mockResolvedValue({});
    setQuery({ totpEnabled: false });
  });

  it('reads the settings query from the cache only', async () => {
    await renderTotp();

    expect(mockSettingsQuery).toHaveBeenCalledWith({ fetchPolicy: 'cache-only' });
  });

  it('renders nothing for a self-custodial account', async () => {
    mockActiveAccount.mockReturnValue({ type: AccountType.SelfCustodial });

    const { toJSON } = await renderTotp();

    expect(toJSON()).toBeNull();
  });

  it('renders the row when there is no active account', async () => {
    mockActiveAccount.mockReturnValue(undefined);

    const { getByText } = await renderTotp();

    expect(getByText(LL.AccountScreen.totp())).toBeTruthy();
  });

  it('shows a skeleton instead of the row while the query loads', async () => {
    setQuery({ totpEnabled: false, loading: true });

    const { queryByText } = await renderTotp();

    expect(queryByText(LL.AccountScreen.totp())).toBeNull();
  });

  describe('when two-factor authentication is disabled', () => {
    it('shows the title without an enabled subtitle or delete button', async () => {
      const { getByText, queryByText, queryByTestId } = await renderTotp();

      expect(getByText(LL.AccountScreen.totp())).toBeTruthy();
      expect(queryByText(LL.common.enabled())).toBeNull();
      expect(queryByTestId('icon-button-close')).toBeNull();
    });

    it('treats missing data as disabled', async () => {
      setQuery({ totpEnabled: undefined });

      const { queryByText } = await renderTotp();

      expect(queryByText(LL.common.enabled())).toBeNull();
    });

    it('navigates to the registration flow when the row is pressed', async () => {
      const { getByTestId } = await renderTotp();

      await fireEvent.press(getByTestId(LL.AccountScreen.totp()));

      expect(mockNavigate).toHaveBeenCalledWith('totpRegistrationInitiate');
    });
  });

  describe('when two-factor authentication is enabled', () => {
    beforeEach(() => setQuery({ totpEnabled: true }));

    it('shows the enabled subtitle and a delete button', async () => {
      const { getByText, getByTestId } = await renderTotp();

      expect(getByText(LL.common.enabled())).toBeTruthy();
      expect(getByTestId('icon-button-close')).toBeTruthy();
    });

    it('does not navigate when the row is pressed', async () => {
      const { getByTestId } = await renderTotp();

      await fireEvent.press(getByTestId(LL.AccountScreen.totp()));

      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('asks for confirmation before deleting', async () => {
      const { getByTestId } = await renderTotp();

      await fireEvent.press(getByTestId('icon-button-close'));

      expect(Alert.alert).toHaveBeenCalledWith(
        LL.AccountScreen.totpDeleteAlertTitle(),
        LL.AccountScreen.totpDeleteAlertContent(),
        expect.any(Array),
      );
      expect(alertButtons().map(({ text }) => text)).toEqual([LL.common.cancel(), LL.common.ok()]);
    });

    it('does nothing when the confirmation is cancelled', async () => {
      const { getByTestId } = await renderTotp();
      await fireEvent.press(getByTestId('icon-button-close'));

      await pressAlertButton(LL.common.cancel());

      expect(mockTotpDelete).not.toHaveBeenCalled();
      expect(Alert.alert).toHaveBeenCalledTimes(1);
    });

    it('deletes, refetches and reports deactivation on success', async () => {
      mockTotpDelete.mockResolvedValue({
        data: { userTotpDelete: { errors: [], me: { totpEnabled: false } } },
      });
      const { getByTestId } = await renderTotp();
      await fireEvent.press(getByTestId('icon-button-close'));

      await pressAlertButton(LL.common.ok());

      expect(mockTotpDelete).toHaveBeenCalledTimes(1);
      expect(mockRefetch).toHaveBeenCalledTimes(1);
      expect(Alert.alert).toHaveBeenLastCalledWith(LL.AccountScreen.totpDeactivated());
    });

    it('shows a spinner while the delete is in flight', async () => {
      let resolveDelete: (value: unknown) => void = () => {};
      mockTotpDelete.mockReturnValue(
        new Promise((resolve) => {
          resolveDelete = resolve;
        }),
      );
      const view = await renderTotp();
      const { getByTestId, queryByText } = view;
      await fireEvent.press(getByTestId('icon-button-close'));
      const okButton = alertButtons().find(({ text }) => text === LL.common.ok());

      let pending: Promise<void> | void;
      await act(() => {
        pending = okButton?.onPress?.();
      });

      expect(queryActivityIndicator(view)).not.toBeNull();
      expect(queryByText(LL.AccountScreen.totp())).toBeNull();

      await act(async () => {
        resolveDelete({
          data: { userTotpDelete: { errors: [], me: { totpEnabled: false } } },
        });
        await pending;
      });

      expect(queryActivityIndicator(view)).toBeNull();
      expect(queryByText(LL.AccountScreen.totp())).not.toBeNull();
    });

    it('shows the first server error when totp is still enabled', async () => {
      const errors = [{ message: 'Cannot delete' }, { message: 'Second' }];
      mockTotpDelete.mockResolvedValue({
        data: { userTotpDelete: { errors, me: { totpEnabled: true } } },
      });
      const { getByTestId } = await renderTotp();
      await fireEvent.press(getByTestId('icon-button-close'));

      await pressAlertButton(LL.common.ok());

      expect(mockRefetch).toHaveBeenCalledTimes(1);
      // biome-ignore lint/suspicious/noConsole: asserts the screen's deliberate diagnostic log
      expect(console.log).toHaveBeenCalledWith(errors);
      expect(Alert.alert).toHaveBeenLastCalledWith(LL.common.error(), 'Cannot delete');
    });

    it('shows an error without a message when there is no data and no errors', async () => {
      mockTotpDelete.mockResolvedValue({
        data: { userTotpDelete: { errors: [], me: null } },
      });
      const { getByTestId } = await renderTotp();
      await fireEvent.press(getByTestId('icon-button-close'));

      await pressAlertButton(LL.common.ok());

      expect(Alert.alert).toHaveBeenLastCalledWith(LL.common.error(), undefined);
    });

    it('shows an error without a message when the response has no data', async () => {
      mockTotpDelete.mockResolvedValue({ data: undefined });
      const { getByTestId } = await renderTotp();
      await fireEvent.press(getByTestId('icon-button-close'));

      await pressAlertButton(LL.common.ok());

      // biome-ignore lint/suspicious/noConsole: asserts the screen's deliberate diagnostic log
      expect(console.log).toHaveBeenCalledWith(undefined);
      expect(Alert.alert).toHaveBeenLastCalledWith(LL.common.error(), undefined);
    });

    // Looks off: the spinner is never cleared when the mutation throws, so the
    // row stays a spinner until the component remounts.
    it('shows a generic error and keeps the spinner when the mutation throws', async () => {
      mockTotpDelete.mockRejectedValue(new Error('network'));
      const view = await renderTotp();
      const { getByTestId, queryByText } = view;
      await fireEvent.press(getByTestId('icon-button-close'));

      await pressAlertButton(LL.common.ok());

      expect(mockRefetch).not.toHaveBeenCalled();
      expect(Alert.alert).toHaveBeenLastCalledWith(LL.common.error());
      expect(queryActivityIndicator(view)).not.toBeNull();
      expect(queryByText(LL.AccountScreen.totp())).toBeNull();
    });
  });
});
