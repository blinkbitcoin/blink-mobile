import { AccountLevel, LevelContextProvider } from '@app/graphql/level-context';
import TypesafeI18n from '@app/i18n/i18n-react';
import { i18nObject } from '@app/i18n/i18n-util';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import { dark, light } from '@app/rne-theme/colors';
import { UpgradeTrialAccount } from '@app/screens/settings-screen/account/settings/upgrade-trial-account';
import { createTheme, ThemeProvider } from '@rn-vui/themed';
import { act, fireEvent, render, screen } from '@testing-library/react-native';

let mockHasBalance = false;
let mockFocusCallback: (() => void) | undefined;

jest.mock('@app/screens/settings-screen/account/show-warning-secure-account-hook', () => ({
  useShowWarningSecureAccount: () => mockHasBalance,
}));

// Runs the focus callback once on mount (as navigation does on first focus) and keeps
// it so a test can simulate the screen regaining focus.
jest.mock('@react-navigation/native', () => {
  const { useEffect } = jest.requireActual('react');
  return {
    ...jest.requireActual('@react-navigation/native'),
    useFocusEffect: (callback: () => void) => {
      mockFocusCallback = callback;
      useEffect(() => callback(), [callback]);
    },
  };
});

// The real modal pulls in navigation and limits queries; this stand-in exposes the
// props the screen hands it.
jest.mock('@app/components/upgrade-account-modal', () => {
  const { Pressable: P, Text: T, View: V } = jest.requireActual('react-native');
  return {
    TrialAccountLimitsModal: ({
      isVisible,
      closeModal,
      beforeSubmit,
    }: {
      isVisible: boolean;
      closeModal: () => void;
      beforeSubmit?: () => void;
    }) => (
      <V testID="limits-modal">
        <T testID="limits-modal-visible">{String(isVisible)}</T>
        <P testID="limits-modal-close" onPress={closeModal} />
        <P testID="limits-modal-submit" onPress={beforeSubmit} />
      </V>
    ),
  };
});

loadLocale('en');
const LL = i18nObject('en');

const theme = createTheme({ lightColors: light, darkColors: dark, mode: 'light' });

const renderAtLevel = async (currentLevel: AccountLevel) =>
  render(
    <ThemeProvider theme={theme}>
      <TypesafeI18n locale="en">
        <LevelContextProvider
          value={{
            isAtLeastLevelZero: currentLevel !== AccountLevel.NonAuth,
            isAtLeastLevelOne: false,
            isAtLeastLevelTwo: false,
            isAtLeastLevelThree: false,
            currentLevel,
          }}
        >
          <UpgradeTrialAccount />
        </LevelContextProvider>
      </TypesafeI18n>
    </ThemeProvider>,
  );

const modalVisible = () => screen.getByTestId('limits-modal-visible').props.children;

describe('UpgradeTrialAccount', () => {
  beforeEach(() => {
    mockHasBalance = false;
    mockFocusCallback = undefined;
  });

  it.each([AccountLevel.One, AccountLevel.Two, AccountLevel.NonAuth])(
    'renders nothing at level %s',
    async (level) => {
      await renderAtLevel(level);

      expect(screen.queryByText(LL.common.trialAccount())).toBeNull();
      expect(screen.queryByTestId('limits-modal')).toBeNull();
    },
  );

  it('shows the trial account card with the modal hidden at level zero', async () => {
    await renderAtLevel(AccountLevel.Zero);

    expect(screen.getByText(LL.common.trialAccount())).toBeTruthy();
    expect(screen.getByText(LL.AccountScreen.itsATrialAccount())).toBeTruthy();
    expect(screen.getByText(LL.common.backupAccount())).toBeTruthy();
    expect(screen.queryByText(new RegExp(LL.AccountScreen.fundsMoreThan5Dollars()))).toBeNull();
    expect(modalVisible()).toBe('false');
  });

  it('warns about funds over $5 when the account holds a balance', async () => {
    mockHasBalance = true;
    await renderAtLevel(AccountLevel.Zero);

    expect(screen.getByText(`⚠️ ${LL.AccountScreen.fundsMoreThan5Dollars()}`)).toBeTruthy();
  });

  it('opens the limits modal from the backup button and closes it again', async () => {
    await renderAtLevel(AccountLevel.Zero);

    await fireEvent.press(screen.getByText(LL.common.backupAccount()));
    expect(modalVisible()).toBe('true');

    await fireEvent.press(screen.getByTestId('limits-modal-close'));
    expect(modalVisible()).toBe('false');
  });

  it('does not reopen the modal on refocus unless the user went on to upgrade', async () => {
    await renderAtLevel(AccountLevel.Zero);

    await act(() => mockFocusCallback?.());

    expect(modalVisible()).toBe('false');
  });

  it('reopens the modal once when the screen regains focus after starting the upgrade', async () => {
    await renderAtLevel(AccountLevel.Zero);

    await fireEvent.press(screen.getByTestId('limits-modal-submit'));
    await act(() => mockFocusCallback?.());
    expect(modalVisible()).toBe('true');

    await fireEvent.press(screen.getByTestId('limits-modal-close'));
    await act(() => mockFocusCallback?.());
    expect(modalVisible()).toBe('false');
  });
});
