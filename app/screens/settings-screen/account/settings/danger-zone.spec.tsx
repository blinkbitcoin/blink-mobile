import { AccountLevel } from '@app/graphql/level-context';
import { dark, light } from '@app/rne-theme/colors';
import { DangerZoneSettings } from '@app/screens/settings-screen/account/settings/danger-zone';
import { AccountType } from '@app/types/wallet';
import { createTheme, ThemeProvider } from '@rn-vui/themed';
import { fireEvent, render, screen } from '@testing-library/react-native';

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

const renderDangerZone = () =>
  render(
    <ThemeProvider theme={theme}>
      <DangerZoneSettings />
    </ThemeProvider>,
  );

const toggle = () => fireEvent.press(screen.getByText('Danger zone'));

describe('DangerZoneSettings', () => {
  beforeEach(() => {
    mockLevel = levelOne;
    mockActiveAccount = { type: AccountType.Custodial };
  });

  it('renders nothing for an unauthenticated custodial user', () => {
    mockLevel = levelNonAuth;
    const { toJSON } = renderDangerZone();

    expect(toJSON()).toBeNull();
    expect(screen.queryByText('Danger zone')).toBeNull();
  });

  it('renders nothing when there is no active account and the user is not level zero', () => {
    mockLevel = levelNonAuth;
    mockActiveAccount = undefined;
    renderDangerZone();

    expect(screen.queryByText('Danger zone')).toBeNull();
  });

  it('starts collapsed with a right caret and no actions', () => {
    renderDangerZone();

    expect(screen.getByText('Danger zone')).toBeTruthy();
    expect(screen.getByTestId('icon-caret-right')).toBeTruthy();
    expect(screen.queryByTestId('icon-caret-down')).toBeNull();
    expect(screen.queryByText('log out')).toBeNull();
    expect(screen.queryByText('custodial delete')).toBeNull();
    expect(screen.queryByText('self-custodial delete')).toBeNull();
  });

  it('shows log out and delete for a level one custodial user once expanded', () => {
    renderDangerZone();
    toggle();

    expect(screen.getByTestId('icon-caret-down')).toBeTruthy();
    expect(screen.getByText('log out')).toBeTruthy();
    expect(screen.getByText('custodial delete')).toBeTruthy();
    expect(screen.queryByText('self-custodial delete')).toBeNull();
  });

  it('collapses again on a second press', () => {
    renderDangerZone();
    toggle();
    toggle();

    expect(screen.getByTestId('icon-caret-right')).toBeTruthy();
    expect(screen.queryByText('log out')).toBeNull();
    expect(screen.queryByText('custodial delete')).toBeNull();
  });

  it('shows only delete for a level zero custodial user', () => {
    mockLevel = levelZero;
    renderDangerZone();
    toggle();

    expect(screen.queryByText('log out')).toBeNull();
    expect(screen.getByText('custodial delete')).toBeTruthy();
  });

  it('shows the self-custodial delete for a self-custodial account even when not authenticated', () => {
    mockLevel = levelNonAuth;
    mockActiveAccount = { type: AccountType.SelfCustodial };
    renderDangerZone();

    expect(screen.queryByText('self-custodial delete')).toBeNull();
    toggle();

    expect(screen.getByText('self-custodial delete')).toBeTruthy();
    expect(screen.queryByText('log out')).toBeNull();
    expect(screen.queryByText('custodial delete')).toBeNull();
  });

  it('hides delete when the level reports zero access but the current level is still NonAuth', () => {
    mockLevel = { ...levelZero, currentLevel: AccountLevel.NonAuth };
    renderDangerZone();
    toggle();

    expect(screen.getByText('Danger zone')).toBeTruthy();
    expect(screen.queryByText('custodial delete')).toBeNull();
    expect(screen.queryByText('log out')).toBeNull();
  });

  it('ignores custodial level for a self-custodial account', () => {
    mockActiveAccount = { type: AccountType.SelfCustodial };
    renderDangerZone();
    toggle();

    expect(screen.getByText('self-custodial delete')).toBeTruthy();
    expect(screen.queryByText('log out')).toBeNull();
  });
});
