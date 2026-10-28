import theme from '@app/rne-theme/theme';
import { RecoveryBackupSetting } from '@app/screens/settings-screen/settings/recovery-backup';
import { AccountType } from '@app/types/wallet';
import { ThemeProvider } from '@rn-vui/themed';
import { fireEvent, render } from '@testing-library/react-native';

const mockNavigate = jest.fn();
const mockUseAccountRegistry = jest.fn();

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: mockNavigate }),
}));

jest.mock('@app/hooks/use-account-registry', () => ({
  useAccountRegistry: () => mockUseAccountRegistry(),
}));

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({
    LL: {
      RecoveryBundleScreen: {
        settingsTitle: () => 'Recovery backup',
      },
    },
  }),
}));

const renderRow = async () =>
  render(
    <ThemeProvider theme={theme}>
      <RecoveryBackupSetting />
    </ThemeProvider>,
  );

describe('RecoveryBackupSetting', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseAccountRegistry.mockReturnValue({
      activeAccount: { type: AccountType.SelfCustodial },
    });
  });

  it('opens the recovery backup screen for a self-custodial account', async () => {
    const { getByText } = await renderRow();

    await fireEvent.press(getByText('Recovery backup'));

    expect(mockNavigate).toHaveBeenCalledWith('selfCustodialRecoveryBackup');
  });

  it('renders nothing when the active account is custodial', async () => {
    mockUseAccountRegistry.mockReturnValue({
      activeAccount: { type: AccountType.Custodial },
    });

    const { queryByText } = await renderRow();

    expect(queryByText('Recovery backup')).toBeNull();
  });

  it('renders nothing when there is no active account', async () => {
    mockUseAccountRegistry.mockReturnValue({ activeAccount: undefined });

    const { queryByText } = await renderRow();

    expect(queryByText('Recovery backup')).toBeNull();
  });
});
