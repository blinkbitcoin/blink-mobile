import { QrCodeComponent } from '@app/components/totp-export/totp-qr';
import theme from '@app/rne-theme/theme';
import { ThemeProvider } from '@rn-vui/themed';
import { render } from '@testing-library/react-native';
import QRCode from 'react-native-qrcode-svg';

const OTPAUTH = 'otpauth://totp/Blink:alice?secret=JBSWY3DPEHPK3PXP&issuer=Blink';

const renderQr = () =>
  render(
    <ThemeProvider theme={theme}>
      <QrCodeComponent value={OTPAUTH} />
    </ThemeProvider>,
  );

describe('QrCodeComponent', () => {
  it('encodes the given value in a 200px QR code', () => {
    const screen = renderQr();

    expect(screen.UNSAFE_getByType(QRCode).props).toEqual({ value: OTPAUTH, size: 200 });
  });

  it('frames the QR code on a padded, rounded white card', () => {
    const { root } = renderQr();

    expect(root.type).toBe('View');
    expect(root).toHaveStyle({
      padding: 20,
      borderRadius: 10,
      backgroundColor: '#FFFFFF',
    });
  });
});
