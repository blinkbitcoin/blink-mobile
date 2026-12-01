import theme from '@app/rne-theme/theme';
import { StableBalanceSetting } from '@app/screens/settings-screen/settings/stable-balance';
import { AccountType } from '@app/types/wallet';
import { ThemeProvider } from '@rn-vui/themed';
import { fireEvent, render } from '@testing-library/react-native';

const mockNavigate = jest.fn();
const mockUseFeatureFlags = jest.fn();
const mockUseAccountRegistry = jest.fn();

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: mockNavigate }),
}));

jest.mock('@app/config/feature-flags-context', () => ({
  useFeatureFlags: () => mockUseFeatureFlags(),
}));

let mockIsAnonMode = false;
const mockPromptEnhancedMode = jest.fn();
jest.mock('@app/self-custodial/hooks/use-self-custodial-account-mode', () => ({
  useSelfCustodialAccountMode: () => ({ isAnonMode: mockIsAnonMode }),
}));
jest.mock('@app/components/enhanced-mode-prompt', () => ({
  useEnhancedModePrompt: () => ({ promptEnhancedMode: mockPromptEnhancedMode }),
}));

jest.mock('@app/hooks/use-account-registry', () => ({
  useAccountRegistry: () => mockUseAccountRegistry(),
}));

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({
    LL: {
      StableBalance: {
        settingsRowTitle: () => 'Stable Balance',
      },
    },
  }),
}));

const renderRow = async () =>
  render(
    <ThemeProvider theme={theme}>
      <StableBalanceSetting />
    </ThemeProvider>,
  );

describe('StableBalanceSetting', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockIsAnonMode = false;
    mockUseFeatureFlags.mockReturnValue({
      nonCustodialEnabled: true,
      stableBalanceEnabled: true,
    });
    mockUseAccountRegistry.mockReturnValue({
      activeAccount: { type: AccountType.SelfCustodial },
    });
  });

  it('renders the row when flags are on and account is self-custodial', async () => {
    const { getByText } = await renderRow();

    expect(getByText('Stable Balance')).toBeTruthy();
  });

  it('navigates to stableBalanceSettings when tapped', async () => {
    const { getByText } = await renderRow();

    await fireEvent.press(getByText('Stable Balance'));

    expect(mockNavigate).toHaveBeenCalledWith('stableBalanceSettings');
  });

  it('greys the row and offers the Enhanced prompt in Anon mode', async () => {
    mockIsAnonMode = true;

    const { getByLabelText } = await renderRow();

    /** The gated row leaves the accessibility tree; the gate stands in for it. */
    await fireEvent.press(getByLabelText('Stable Balance'));

    expect(mockPromptEnhancedMode).toHaveBeenCalledTimes(1);
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('renders nothing when nonCustodialEnabled is false', async () => {
    mockUseFeatureFlags.mockReturnValue({
      nonCustodialEnabled: false,
      stableBalanceEnabled: true,
    });

    const { queryByText } = await renderRow();

    expect(queryByText('Stable Balance')).toBeNull();
  });

  it('renders nothing when stableBalanceEnabled is false', async () => {
    mockUseFeatureFlags.mockReturnValue({
      nonCustodialEnabled: true,
      stableBalanceEnabled: false,
    });

    const { queryByText } = await renderRow();

    expect(queryByText('Stable Balance')).toBeNull();
  });

  it('renders nothing when the active account is custodial', async () => {
    mockUseAccountRegistry.mockReturnValue({
      activeAccount: { type: AccountType.Custodial },
    });

    const { queryByText } = await renderRow();

    expect(queryByText('Stable Balance')).toBeNull();
  });

  it('renders nothing when there is no active account', async () => {
    mockUseAccountRegistry.mockReturnValue({ activeAccount: undefined });

    const { queryByText } = await renderRow();

    expect(queryByText('Stable Balance')).toBeNull();
  });
});
