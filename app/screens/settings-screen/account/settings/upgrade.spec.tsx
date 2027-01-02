import { AccountLevel, LevelContextProvider } from '@app/graphql/level-context';
import TypesafeI18n from '@app/i18n/i18n-react';
import { i18nObject } from '@app/i18n/i18n-util';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import { dark, light } from '@app/rne-theme/colors';
import { UpgradeAccountLevelOne } from '@app/screens/settings-screen/account/settings/upgrade';
import { createTheme, ThemeProvider } from '@rn-vui/themed';
import { fireEvent, render, screen } from '@testing-library/react-native';

const mockNavigate = jest.fn();

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate }),
}));

loadLocale('en');
const LL = i18nObject('en');

const theme = createTheme({ lightColors: light, darkColors: dark, mode: 'light' });

const renderAtLevel = async (currentLevel: AccountLevel) =>
  render(
    <ThemeProvider theme={theme}>
      <TypesafeI18n locale="en">
        <LevelContextProvider
          value={{
            isAtLeastLevelZero: true,
            isAtLeastLevelOne: currentLevel !== AccountLevel.Zero,
            isAtLeastLevelTwo: false,
            isAtLeastLevelThree: false,
            currentLevel,
          }}
        >
          <UpgradeAccountLevelOne />
        </LevelContextProvider>
      </TypesafeI18n>
    </ThemeProvider>,
  );

describe('UpgradeAccountLevelOne', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('shows the identity verification row at level one and opens onboarding on press', async () => {
    await renderAtLevel(AccountLevel.One);

    expect(screen.getByText(LL.AccountScreen.identityVerification())).toBeTruthy();

    await fireEvent.press(screen.getByTestId(LL.AccountScreen.identityVerification()));
    expect(mockNavigate).toHaveBeenCalledWith('fullOnboardingFlow');
  });

  it.each([AccountLevel.Zero, AccountLevel.Two, AccountLevel.Three, AccountLevel.NonAuth])(
    'renders nothing at level %s',
    async (level) => {
      await renderAtLevel(level);

      expect(screen.queryByText(LL.AccountScreen.identityVerification())).toBeNull();
      expect(screen.toJSON()).toBeNull();
    },
  );
});
