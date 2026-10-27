import {
  authenticatorAccountLabel,
  CopySecretComponent,
  compactSetupKey,
} from '@app/components/totp-export';
import TypesafeI18n from '@app/i18n/i18n-react';
import { i18nObject } from '@app/i18n/i18n-util';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import theme from '@app/rne-theme/theme';
import { ThemeProvider } from '@rn-vui/themed';
import { fireEvent, render, screen } from '@testing-library/react-native';
import type React from 'react';
import { StyleSheet } from 'react-native';

loadLocale('en');
const LL = i18nObject('en');

const mockCopyToClipboard = jest.fn();
const mockUseClipboard = jest.fn();
jest.mock('@app/hooks', () => ({
  ...jest.requireActual('@app/hooks'),
  useClipboard: (clearAfterMs?: number) => {
    mockUseClipboard(clearAfterMs);
    return { copyToClipboard: mockCopyToClipboard };
  },
}));

const mockSetClipboard = jest.fn();
const mockGetClipboard = jest.fn();
jest.mock('@react-native-clipboard/clipboard', () => ({
  setString: (...args: unknown[]) => mockSetClipboard(...args),
  getString: () => mockGetClipboard(),
}));

const SECRET = 'ABCD EFGH IJKL';

const renderField = (props: Partial<React.ComponentProps<typeof CopySecretComponent>>) =>
  render(
    <ThemeProvider theme={theme}>
      <TypesafeI18n locale="en">
        <CopySecretComponent secret={SECRET} {...props} />
      </TypesafeI18n>
    </ThemeProvider>,
  );

const fieldBorderColor = () =>
  StyleSheet.flatten(screen.getByTestId('setup-key-copy').props.style).borderColor;

describe('compactSetupKey', () => {
  it('drops every space the key is shown or typed with', () => {
    expect(compactSetupKey(' ABCD EFGH\tIJKL ')).toBe('ABCDEFGHIJKL');
  });
});

describe('authenticatorAccountLabel', () => {
  it('names the account by its username', () => {
    expect(authenticatorAccountLabel({ id: 'user-id', username: 'someone' })).toBe('someone');
  });

  it('names an account without one by its user id', () => {
    expect(authenticatorAccountLabel({ id: 'user-id', username: null })).toBe('user-id');
  });
});

describe('CopySecretComponent', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('shows the key as it was handed', async () => {
    await renderField({});

    expect(screen.getByText(SECRET)).toBeTruthy();
  });

  it('copies the key whole, without its spaces, and says so', async () => {
    await renderField({});

    await fireEvent.press(screen.getByTestId('setup-key-copy'));

    expect(mockCopyToClipboard).toHaveBeenCalledWith({
      content: 'ABCDEFGHIJKL',
      message: LL.CopySecretComponent.toastMessage(),
    });
  });

  /** A timed clear reads the clipboard back, which on iOS prompts for paste permission
   *  once the user has copied the code their authenticator made. */
  it('sets no timed clear on the copied key', async () => {
    await renderField({});

    expect(mockUseClipboard).toHaveBeenCalledWith(undefined);
  });

  /** Reading it back first would raise the paste prompt on iOS. */
  it('wipes the clipboard blind once it is gone, after a copy', async () => {
    const { unmount } = await renderField({});
    await fireEvent.press(screen.getByTestId('setup-key-copy'));

    await unmount();

    expect(mockSetClipboard).toHaveBeenCalledWith('');
    expect(mockGetClipboard).not.toHaveBeenCalled();
  });

  it('leaves the clipboard alone once it is gone, when nothing was copied', async () => {
    const { unmount } = await renderField({});

    await unmount();

    expect(mockSetClipboard).not.toHaveBeenCalled();
  });

  it('tells the screen after each copy', async () => {
    const onCopy = jest.fn();
    await renderField({ onCopy });

    await fireEvent.press(screen.getByTestId('setup-key-copy'));
    await fireEvent.press(screen.getByTestId('setup-key-copy'));

    expect(onCopy).toHaveBeenCalledTimes(2);
  });

  it('outlines the field in the primary colour only where copying is the step to take', async () => {
    const { unmount } = await renderField({ isHighlighted: true });
    expect(fieldBorderColor()).toBe(theme.lightColors?.primary);
    await unmount();

    await renderField({});
    expect(fieldBorderColor()).toBe(theme.lightColors?.transparent);
  });
});
