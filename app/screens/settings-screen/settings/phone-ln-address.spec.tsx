import theme from '@app/rne-theme/theme';
import { PhoneLnAddress } from '@app/screens/settings-screen/settings/phone-ln-address';
import { AccountType } from '@app/types/wallet';
import { ThemeProvider } from '@rn-vui/themed';
import { fireEvent, render } from '@testing-library/react-native';

const mockCopyToClipboard = jest.fn();
const mockUseAccountRegistry = jest.fn();
const mockUseLoginMethods = jest.fn();

jest.mock('@app/hooks', () => ({
  useAppConfig: () => ({
    appConfig: { blinkInstance: { lnAddressHostname: 'blink.sv' } },
  }),
  useClipboard: () => ({ copyToClipboard: mockCopyToClipboard }),
}));

jest.mock('@app/hooks/use-account-registry', () => ({
  useAccountRegistry: () => mockUseAccountRegistry(),
}));

jest.mock('@app/screens/settings-screen/account/login-methods-hook', () => ({
  useLoginMethods: () => mockUseLoginMethods(),
}));

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({
    LL: {
      BlinkAddressScreen: {
        copiedLightningAddressToClipboard: () => 'Copied Lightning address to clipboard',
      },
    },
  }),
}));

const renderRow = async () =>
  render(
    <ThemeProvider theme={theme}>
      <PhoneLnAddress />
    </ThemeProvider>,
  );

describe('PhoneLnAddress', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseAccountRegistry.mockReturnValue({
      activeAccount: { type: AccountType.Custodial },
    });
    mockUseLoginMethods.mockReturnValue({
      loading: false,
      phone: '+50370000000',
      phoneVerified: true,
    });
  });

  it('shows the phone lightning address on the instance hostname', async () => {
    const { getByText } = await renderRow();

    expect(getByText('+50370000000@blink.sv')).toBeTruthy();
  });

  it('copies the address with a confirmation message when tapped', async () => {
    const { getByText } = await renderRow();

    await fireEvent.press(getByText('+50370000000@blink.sv'));

    expect(mockCopyToClipboard).toHaveBeenCalledWith({
      content: '+50370000000@blink.sv',
      message: 'Copied Lightning address to clipboard',
    });
  });

  it('copies the address when the copy icon is tapped', async () => {
    const { getByTestId } = await renderRow();

    await fireEvent.press(getByTestId('+50370000000@blink.sv-right'));

    expect(mockCopyToClipboard).toHaveBeenCalledWith(
      expect.objectContaining({ content: '+50370000000@blink.sv' }),
    );
  });

  it('renders a skeleton instead of the address while login methods load', async () => {
    mockUseLoginMethods.mockReturnValue({
      loading: true,
      phone: '+50370000000',
      phoneVerified: true,
    });

    const { queryByText } = await renderRow();

    expect(queryByText('+50370000000@blink.sv')).toBeNull();
  });

  it('renders nothing for a self-custodial account', async () => {
    mockUseAccountRegistry.mockReturnValue({
      activeAccount: { type: AccountType.SelfCustodial },
    });

    const { toJSON } = await renderRow();

    expect(toJSON()).toBeNull();
  });

  it('renders nothing when the phone is not verified', async () => {
    mockUseLoginMethods.mockReturnValue({
      loading: false,
      phone: '+50370000000',
      phoneVerified: false,
    });

    const { toJSON } = await renderRow();

    expect(toJSON()).toBeNull();
  });

  it('renders nothing when there is no phone', async () => {
    mockUseLoginMethods.mockReturnValue({
      loading: false,
      phone: undefined,
      phoneVerified: true,
    });

    const { toJSON } = await renderRow();

    expect(toJSON()).toBeNull();
  });

  it('still renders when there is no active account', async () => {
    mockUseAccountRegistry.mockReturnValue({ activeAccount: undefined });

    const { getByText } = await renderRow();

    expect(getByText('+50370000000@blink.sv')).toBeTruthy();
  });
});
