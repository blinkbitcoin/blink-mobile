import theme from '@app/rne-theme/theme';
import { OnDeviceSecuritySetting } from '@app/screens/settings-screen/settings/sp-security';
import { ThemeProvider } from '@rn-vui/themed';
import { act, fireEvent, render } from '@testing-library/react-native';

const mockNavigate = jest.fn();
const mockGetIsBiometricsEnabled = jest.fn();
const mockGetIsPinEnabled = jest.fn();

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: mockNavigate }),
}));

jest.mock('@app/utils/storage/secureStorage', () => ({
  __esModule: true,
  default: {
    getIsBiometricsEnabled: () => mockGetIsBiometricsEnabled(),
    getIsPinEnabled: () => mockGetIsPinEnabled(),
  },
}));

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({
    LL: { common: { onDeviceSecurity: () => 'Security and privacy' } },
  }),
}));

const renderRow = async () =>
  render(
    <ThemeProvider theme={theme}>
      <OnDeviceSecuritySetting />
    </ThemeProvider>,
  );

const pressRow = async (title: string, getByText: (text: string) => unknown) => {
  await act(async () => {
    await fireEvent.press(getByText(title) as never);
  });
};

describe('OnDeviceSecuritySetting', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetIsBiometricsEnabled.mockResolvedValue(true);
    mockGetIsPinEnabled.mockResolvedValue(false);
  });

  it('renders the security row', async () => {
    const { getByText } = await renderRow();

    expect(getByText('Security and privacy')).toBeTruthy();
    expect(mockGetIsBiometricsEnabled).not.toHaveBeenCalled();
  });

  it('reads the stored security flags and passes them to the security screen', async () => {
    const { getByText } = await renderRow();

    await pressRow('Security and privacy', getByText);

    expect(mockGetIsBiometricsEnabled).toHaveBeenCalledTimes(1);
    expect(mockGetIsPinEnabled).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith('security', {
      mIsBiometricsEnabled: true,
      mIsPinEnabled: false,
    });
  });

  it('passes the opposite flags through unchanged', async () => {
    mockGetIsBiometricsEnabled.mockResolvedValue(false);
    mockGetIsPinEnabled.mockResolvedValue(true);
    const { getByText } = await renderRow();

    await pressRow('Security and privacy', getByText);

    expect(mockNavigate).toHaveBeenCalledWith('security', {
      mIsBiometricsEnabled: false,
      mIsPinEnabled: true,
    });
  });
});
