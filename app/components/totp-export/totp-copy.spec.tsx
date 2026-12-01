import { CopySecretComponent } from '@app/components/totp-export/totp-copy';
import TypesafeI18n from '@app/i18n/i18n-react';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import theme from '@app/rne-theme/theme';
import { ThemeProvider } from '@rn-vui/themed';
import { fireEvent, render } from '@testing-library/react-native';

const mockCopyToClipboard = jest.fn();
jest.mock('@app/hooks', () => ({
  useClipboard: () => ({ copyToClipboard: mockCopyToClipboard }),
}));

const SECRET = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP';

const renderCopy = async () =>
  render(
    <ThemeProvider theme={theme}>
      <TypesafeI18n locale="en">
        <CopySecretComponent secret={SECRET} />
      </TypesafeI18n>
    </ThemeProvider>,
  );

describe('CopySecretComponent', () => {
  beforeAll(() => loadLocale('en'));

  beforeEach(() => mockCopyToClipboard.mockClear());

  it('labels the secret and shows it on a single line, truncated in the middle', async () => {
    const { getByText } = await renderCopy();

    expect(getByText('Secret/backup')).toBeTruthy();
    const secret = getByText(SECRET);
    expect(secret.props.numberOfLines).toBe(1);
    expect(secret.props.ellipsizeMode).toBe('middle');
    expect(secret).toHaveStyle({ fontFamily: 'monospace', letterSpacing: 0.5 });
  });

  it('shows a copy icon beside the secret', async () => {
    const { getByTestId } = await renderCopy();

    expect(getByTestId('icon-copy-paste')).toBeTruthy();
  });

  it('does not copy anything until pressed', async () => {
    await renderCopy();

    expect(mockCopyToClipboard).not.toHaveBeenCalled();
  });

  it('copies the secret with a confirmation toast when pressed', async () => {
    const { getByText } = await renderCopy();

    await fireEvent.press(getByText(SECRET));

    expect(mockCopyToClipboard).toHaveBeenCalledTimes(1);
    expect(mockCopyToClipboard).toHaveBeenCalledWith({
      content: SECRET,
      message: 'Secret copied to clipboard!',
    });
  });
});
