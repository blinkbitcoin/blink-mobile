import { SettingsRow } from '@app/screens/settings-screen/row';
import { AccountLevelSetting } from '@app/screens/settings-screen/settings/account-level';
import { AccountType } from '@app/types/wallet';
import { render } from '@testing-library/react-native';

const mockNavigate = jest.fn();
const mockActiveAccount = jest.fn();
let mockLevel = 'ONE';

jest.mock('@app/screens/settings-screen/row', () => ({
  SettingsRow: jest.fn(() => null),
}));

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: mockNavigate }),
}));

jest.mock('@app/graphql/level-context', () => ({
  useLevel: () => ({ currentLevel: mockLevel }),
}));

jest.mock('@app/hooks/use-account-registry', () => ({
  useAccountRegistry: () => ({ activeAccount: mockActiveAccount() }),
}));

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({
    LL: {
      common: { yourAccount: () => 'Your account' },
      AccountScreen: { level: ({ level }: { level: string }) => `Level ${level}` },
      AccountTypeSelectionScreen: { selfCustodialLabel: () => 'Self-custodial' },
    },
  }),
}));

const rowMock = SettingsRow as unknown as jest.Mock;
const readRowProps = () => rowMock.mock.calls[0][0];

describe('AccountLevelSetting', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockLevel = 'ONE';
    mockActiveAccount.mockReturnValue({ type: AccountType.Custodial });
  });

  it('shows the account level for a custodial account', async () => {
    mockLevel = 'TWO';

    await render(<AccountLevelSetting />);

    expect(readRowProps()).toEqual(
      expect.objectContaining({
        title: 'Your account: Level TWO',
        leftBlinkIcon: 'user',
      }),
    );
  });

  it('shows the level when there is no active account', async () => {
    mockActiveAccount.mockReturnValue(undefined);

    await render(<AccountLevelSetting />);

    expect(readRowProps().title).toBe('Your account: Level ONE');
  });

  it('shows the self-custodial label instead of a level for a self-custodial account', async () => {
    mockActiveAccount.mockReturnValue({ type: AccountType.SelfCustodial });

    await render(<AccountLevelSetting />);

    expect(readRowProps().title).toBe('Your account: Self-custodial');
  });

  it('navigates to the account screen when pressed', async () => {
    await render(<AccountLevelSetting />);

    readRowProps().action();

    expect(mockNavigate).toHaveBeenCalledWith('accountScreen');
  });
});
