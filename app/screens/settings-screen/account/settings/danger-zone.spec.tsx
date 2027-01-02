import { AccountLevel } from '@app/graphql/level-context';
import { dark, light } from '@app/rne-theme/colors';
import { fonts } from '@app/rne-theme/fonts';
import appTheme from '@app/rne-theme/theme';
import { DangerZoneSettings } from '@app/screens/settings-screen/account/settings/danger-zone';
import { AccountType } from '@app/types/wallet';
import { createTheme, ThemeProvider } from '@rn-vui/themed';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

type Level = {
  currentLevel: AccountLevel;
  isAtLeastLevelZero: boolean;
  isAtLeastLevelOne: boolean;
};

let mockLevel: Level;
let mockActiveAccount: { type: string } | undefined;

jest.mock('@app/graphql/level-context', () => ({
  ...jest.requireActual('@app/graphql/level-context'),
  useLevel: () => mockLevel,
}));

jest.mock('@app/hooks/use-account-registry', () => ({
  useAccountRegistry: () => ({ activeAccount: mockActiveAccount }),
}));

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({
    LL: { AccountScreen: { dangerZone: () => 'Danger zone' } },
  }),
}));

jest.mock('@app/screens/settings-screen/self-custodial/delete-account', () => {
  const { Text } = jest.requireActual('react-native');
  return { DeleteAccount: () => <Text>self-custodial delete</Text> };
});

jest.mock('@app/screens/settings-screen/account/settings/delete', () => {
  const { Text } = jest.requireActual('react-native');
  return { Delete: () => <Text>custodial delete</Text> };
});

jest.mock('@app/screens/settings-screen/account/settings/logout', () => {
  const { Text } = jest.requireActual('react-native');
  return { LogOut: () => <Text>log out</Text> };
});

const theme = createTheme({ lightColors: light, darkColors: dark, mode: 'light' });

const levelNonAuth: Level = {
  currentLevel: AccountLevel.NonAuth,
  isAtLeastLevelZero: false,
  isAtLeastLevelOne: false,
};
const levelZero: Level = {
  currentLevel: AccountLevel.Zero,
  isAtLeastLevelZero: true,
  isAtLeastLevelOne: false,
};
const levelOne: Level = {
  currentLevel: AccountLevel.One,
  isAtLeastLevelZero: true,
  isAtLeastLevelOne: true,
};

const renderDangerZone = async () =>
  render(
    <ThemeProvider theme={theme}>
      <DangerZoneSettings />
    </ThemeProvider>,
  );

const toggle = async () => fireEvent.press(screen.getByText('Danger zone'));

describe('DangerZoneSettings', () => {
  beforeEach(() => {
    mockLevel = levelOne;
    mockActiveAccount = { type: AccountType.Custodial };
  });

  it('renders nothing for an unauthenticated custodial user', async () => {
    mockLevel = levelNonAuth;
    const { toJSON } = await renderDangerZone();

    expect(toJSON()).toBeNull();
    expect(screen.queryByText('Danger zone')).toBeNull();
  });

  it('renders nothing when there is no active account and the user is not level zero', async () => {
    mockLevel = levelNonAuth;
    mockActiveAccount = undefined;
    await renderDangerZone();

    expect(screen.queryByText('Danger zone')).toBeNull();
  });

  it('starts collapsed with a right caret and no actions', async () => {
    await renderDangerZone();

    expect(screen.getByText('Danger zone')).toBeTruthy();
    expect(screen.getByTestId('icon-caret-right')).toBeTruthy();
    expect(screen.queryByTestId('icon-caret-down')).toBeNull();
    expect(screen.queryByText('log out')).toBeNull();
    expect(screen.queryByText('custodial delete')).toBeNull();
    expect(screen.queryByText('self-custodial delete')).toBeNull();
  });

  /** Log out moved out of the Danger zone: it sits on the account screen instead. */
  it('holds only Close account for a level one custodial user once expanded', async () => {
    await renderDangerZone();
    await toggle();

    expect(screen.getByTestId('icon-caret-down')).toBeTruthy();
    expect(screen.queryByText('log out')).toBeNull();
    expect(screen.getByText('custodial delete')).toBeTruthy();
    expect(screen.queryByText('self-custodial delete')).toBeNull();
  });

  it('collapses again on a second press', async () => {
    await renderDangerZone();
    await toggle();
    await toggle();

    expect(screen.getByTestId('icon-caret-right')).toBeTruthy();
    expect(screen.queryByText('log out')).toBeNull();
    expect(screen.queryByText('custodial delete')).toBeNull();
  });

  it('shows only delete for a level zero custodial user', async () => {
    mockLevel = levelZero;
    await renderDangerZone();
    await toggle();

    expect(screen.queryByText('log out')).toBeNull();
    expect(screen.getByText('custodial delete')).toBeTruthy();
  });

  it('shows the self-custodial delete for a self-custodial account even when not authenticated', async () => {
    mockLevel = levelNonAuth;
    mockActiveAccount = { type: AccountType.SelfCustodial };
    await renderDangerZone();

    expect(screen.queryByText('self-custodial delete')).toBeNull();
    await toggle();

    expect(screen.getByText('self-custodial delete')).toBeTruthy();
    expect(screen.queryByText('log out')).toBeNull();
    expect(screen.queryByText('custodial delete')).toBeNull();
  });

  it('hides delete when the level reports zero access but the current level is still NonAuth', async () => {
    mockLevel = { ...levelZero, currentLevel: AccountLevel.NonAuth };
    await renderDangerZone();
    await toggle();

    expect(screen.getByText('Danger zone')).toBeTruthy();
    expect(screen.queryByText('custodial delete')).toBeNull();
    expect(screen.queryByText('log out')).toBeNull();
  });

  /** The app's theme, whose Text styles carry the font faces this bare one leaves out. */
  it('draws the Danger zone title in the regular face, as the design does', async () => {
    await render(
      <ThemeProvider theme={appTheme}>
        <DangerZoneSettings />
      </ThemeProvider>,
    );

    expect(StyleSheet.flatten(screen.getByText('Danger zone').props.style)).toMatchObject({
      fontFamily: fonts.regular,
    });
  });

  it('ignores custodial level for a self-custodial account', async () => {
    mockActiveAccount = { type: AccountType.SelfCustodial };
    await renderDangerZone();
    await toggle();

    expect(screen.getByText('self-custodial delete')).toBeTruthy();
    expect(screen.queryByText('log out')).toBeNull();
  });
});
