import theme from '@app/rne-theme/theme';
import { SwitchAccountSetting } from '@app/screens/settings-screen/settings/multi-account';
import { ThemeProvider } from '@rn-vui/themed';
import { fireEvent, render } from '@testing-library/react-native';

const mockNavigate = jest.fn();

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: mockNavigate }),
}));

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({
    LL: { AccountScreen: { switchAccount: () => 'Switch account' } },
  }),
}));

const renderRow = async () =>
  render(
    <ThemeProvider theme={theme}>
      <SwitchAccountSetting />
    </ThemeProvider>,
  );

describe('SwitchAccountSetting', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('renders the switch account row', async () => {
    const { getByText } = await renderRow();

    expect(getByText('Switch account')).toBeTruthy();
  });

  it('navigates to the profile screen when tapped', async () => {
    const { getByText } = await renderRow();

    await fireEvent.press(getByText('Switch account'));

    expect(mockNavigate).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith('profileScreen');
  });
});
