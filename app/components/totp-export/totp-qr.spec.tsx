import { QrCodeComponent } from '@app/components/totp-export/totp-qr';
import theme from '@app/rne-theme/theme';
import { ThemeProvider } from '@rn-vui/themed';
import { render } from '@testing-library/react-native';

const mockQrCodeProps = jest.fn();

jest.mock('react-native-qrcode-svg', () => {
  const ReactActual = jest.requireActual<typeof import('react')>('react');
  const RN = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    __esModule: true,
    default: (props: Record<string, unknown>) => {
      mockQrCodeProps(props);
      return ReactActual.createElement(RN.View, { testID: 'qr-code' });
    },
  };
});

const OTPAUTH = 'otpauth://totp/Blink:alice?secret=JBSWY3DPEHPK3PXP&issuer=Blink';

const renderQr = async () =>
  render(
    <ThemeProvider theme={theme}>
      <QrCodeComponent value={OTPAUTH} />
    </ThemeProvider>,
  );

describe('QrCodeComponent', () => {
  it('encodes the given value in a 200px QR code', async () => {
    const screen = await renderQr();

    expect(screen.getByTestId('qr-code')).toBeTruthy();
    expect(mockQrCodeProps).toHaveBeenLastCalledWith({ value: OTPAUTH, size: 200 });
  });

  it('frames the QR code on a padded, rounded white card', async () => {
    const { root } = await renderQr();

    expect(root?.type).toBe('View');
    expect(root).toHaveStyle({
      padding: 20,
      borderRadius: 10,
      backgroundColor: '#FFFFFF',
    });
  });
});
