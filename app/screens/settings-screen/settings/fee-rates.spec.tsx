import theme from '@app/rne-theme/theme';
import { FeeRatesSetting } from '@app/screens/settings-screen/settings/fee-rates';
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
      common: {
        feeRates: () => 'Fee rates',
      },
    },
  }),
}));

const renderRow = async () =>
  render(
    <ThemeProvider theme={theme}>
      <FeeRatesSetting />
    </ThemeProvider>,
  );

describe('FeeRatesSetting', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseAccountRegistry.mockReturnValue({
      activeAccount: { type: AccountType.Custodial },
    });
  });

  it('renders the row', async () => {
    const { getByText } = await renderRow();

    expect(getByText('Fee rates')).toBeTruthy();
  });

  it('navigates to feeRatesScreen when tapped', async () => {
    const { getByText } = await renderRow();

    await fireEvent.press(getByText('Fee rates'));

    expect(mockNavigate).toHaveBeenCalledWith('feeRatesScreen');
  });

  it('renders nothing for a self-custodial account', async () => {
    mockUseAccountRegistry.mockReturnValue({
      activeAccount: { type: AccountType.SelfCustodial },
    });

    const { queryByText } = await renderRow();

    expect(queryByText('Fee rates')).toBeNull();
  });
});
