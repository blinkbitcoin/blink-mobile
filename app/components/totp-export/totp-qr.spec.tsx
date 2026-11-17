import { QrCodeComponent } from '@app/components/totp-export';
import theme from '@app/rne-theme/theme';
import { ThemeProvider } from '@rn-vui/themed';
import { render, screen } from '@testing-library/react-native';
import type React from 'react';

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

const OTPAUTH = 'otpauth://totp/Blink:someone';

const renderCode = async (props: Partial<React.ComponentProps<typeof QrCodeComponent>>) =>
  render(
    <ThemeProvider theme={theme}>
      <QrCodeComponent value={OTPAUTH} {...props} />
    </ThemeProvider>,
  );

describe('QrCodeComponent', () => {
  beforeEach(() => mockQrCodeProps.mockClear());

  it('draws the value at the size it is given', async () => {
    await renderCode({ size: 148 });

    expect(screen.getByTestId('qr-code')).toBeTruthy();
    expect(mockQrCodeProps).toHaveBeenLastCalledWith({ value: OTPAUTH, size: 148 });
  });

  it('keeps the size the API key screen draws it at when none is given', async () => {
    await renderCode({});

    expect(mockQrCodeProps).toHaveBeenLastCalledWith({ value: OTPAUTH, size: 200 });
  });

  it('frames the QR code on a padded, rounded white card', async () => {
    const { root } = await renderCode({});

    expect(root?.type).toBe('View');
    expect(root).toHaveStyle({
      padding: 20,
      borderRadius: 12,
      backgroundColor: theme.lightColors?.staticWhite,
    });
  });

  it('rounds the white frame at the default 12px corner', async () => {
    const { root } = await renderCode({});

    expect(root).toHaveStyle({ padding: 20, borderRadius: 12 });
  });

  it('lets the screen restyle the white frame around the code', async () => {
    const { root } = await renderCode({ containerStyle: { padding: 14, borderRadius: 20 } });

    expect(root).toHaveStyle({
      padding: 14,
      borderRadius: 20,
      backgroundColor: theme.lightColors?.staticWhite,
    });
  });
});
