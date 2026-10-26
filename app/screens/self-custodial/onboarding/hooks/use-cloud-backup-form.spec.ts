import { useCloudBackupForm } from '@app/screens/self-custodial/onboarding/hooks/use-cloud-backup-form';
import { act, renderHook } from '@testing-library/react-native';

let mockFocusCleanup: (() => void) | undefined;

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useFocusEffect: (callback: () => (() => void) | undefined) => {
    mockFocusCleanup = callback();
  },
}));

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({
    LL: {
      BackupScreen: {
        CloudBackup: {
          passwordTooShort: () => 'Minimum 12 characters',
          passwordMismatch: () => 'Passphrases do not match',
        },
      },
    },
  }),
}));

describe('useCloudBackupForm', () => {
  it('starts with encryption disabled and valid', async () => {
    const { result } = await renderHook(() => useCloudBackupForm());
    expect(result.current.isEncrypted).toBe(false);
    expect(result.current.isValid).toBe(true);
  });

  it('toggles encryption and clears passwords', async () => {
    const { result } = await renderHook(() => useCloudBackupForm());

    await act(() => result.current.setPassword('test'));
    await act(() => result.current.toggleEncryption());

    expect(result.current.isEncrypted).toBe(true);
    expect(result.current.password).toBe('');
  });

  it('is invalid when encryption enabled but no password', async () => {
    const { result } = await renderHook(() => useCloudBackupForm());

    await act(() => result.current.toggleEncryption());

    expect(result.current.isValid).toBe(false);
  });

  it('shows password too short error after the field is marked touched', async () => {
    const { result } = await renderHook(() => useCloudBackupForm());

    await act(() => result.current.toggleEncryption());
    await act(() => result.current.setPassword('short'));
    await act(() => result.current.markPasswordTouched());

    expect(result.current.passwordError).toBe('Minimum 12 characters');
    expect(result.current.isValid).toBe(false);
  });

  it('does not show password error while typing before the field is touched', async () => {
    const { result } = await renderHook(() => useCloudBackupForm());

    await act(() => result.current.toggleEncryption());
    await act(() => result.current.setPassword('short'));

    expect(result.current.passwordError).toBeUndefined();
    expect(result.current.isValid).toBe(false);
  });

  it('resets touched flag when encryption is toggled off', async () => {
    const { result } = await renderHook(() => useCloudBackupForm());

    await act(() => result.current.toggleEncryption());
    await act(() => result.current.setPassword('short'));
    await act(() => result.current.markPasswordTouched());

    expect(result.current.passwordError).toBe('Minimum 12 characters');

    await act(() => result.current.toggleEncryption());
    await act(() => result.current.toggleEncryption());
    await act(() => result.current.setPassword('shorty'));

    expect(result.current.passwordError).toBeUndefined();
  });

  it('clears password touched flag when the field is emptied', async () => {
    const { result } = await renderHook(() => useCloudBackupForm());

    await act(() => result.current.toggleEncryption());
    await act(() => result.current.setPassword('short'));
    await act(() => result.current.markPasswordTouched());

    expect(result.current.passwordError).toBe('Minimum 12 characters');

    await act(() => result.current.setPassword(''));
    await act(() => result.current.setPassword('again'));

    expect(result.current.passwordError).toBeUndefined();
  });

  it('clears confirm-password touched flag when the field is emptied', async () => {
    const { result } = await renderHook(() => useCloudBackupForm());

    await act(() => result.current.toggleEncryption());
    await act(() => result.current.setPassword('ValidPass1234!'));
    await act(() => result.current.setConfirmPassword('wrong'));
    await act(() => result.current.markConfirmPasswordTouched());

    expect(result.current.confirmPasswordError).toBe('Passphrases do not match');

    await act(() => result.current.setConfirmPassword(''));
    await act(() => result.current.setConfirmPassword('s'));

    expect(result.current.confirmPasswordError).toBeUndefined();
  });

  it('shows password mismatch error after confirm field is marked touched', async () => {
    const { result } = await renderHook(() => useCloudBackupForm());

    await act(() => result.current.toggleEncryption());
    await act(() => result.current.setPassword('ValidPass1234!'));
    await act(() => result.current.setConfirmPassword('different'));
    await act(() => result.current.markConfirmPasswordTouched());

    expect(result.current.confirmPasswordError).toBe('Passphrases do not match');
    expect(result.current.isValid).toBe(false);
  });

  it('does not show confirm password error while typing before the field is touched', async () => {
    const { result } = await renderHook(() => useCloudBackupForm());

    await act(() => result.current.toggleEncryption());
    await act(() => result.current.setPassword('ValidPass1234!'));
    await act(() => result.current.setConfirmPassword('different'));

    expect(result.current.confirmPasswordError).toBeUndefined();
    expect(result.current.isValid).toBe(false);
  });

  it('is valid when passwords match and meet minimum length', async () => {
    const { result } = await renderHook(() => useCloudBackupForm());

    await act(() => result.current.toggleEncryption());
    await act(() => result.current.setPassword('ValidPass1234!'));
    await act(() => result.current.setConfirmPassword('ValidPass1234!'));

    expect(result.current.passwordError).toBeUndefined();
    expect(result.current.confirmPasswordError).toBeUndefined();
    expect(result.current.isValid).toBe(true);
  });

  it('treats a password of exactly 11 characters as too short', async () => {
    const { result } = await renderHook(() => useCloudBackupForm());

    await act(() => result.current.toggleEncryption());
    await act(() => result.current.setPassword('12345678901'));
    await act(() => result.current.markPasswordTouched());

    expect(result.current.passwordError).toBe('Minimum 12 characters');
    expect(result.current.isValid).toBe(false);
  });

  it('accepts a password of exactly 12 characters', async () => {
    const { result } = await renderHook(() => useCloudBackupForm());

    await act(() => result.current.toggleEncryption());
    await act(() => result.current.setPassword('123456789012'));
    await act(() => result.current.setConfirmPassword('123456789012'));
    await act(() => result.current.markPasswordTouched());

    expect(result.current.passwordError).toBeUndefined();
    expect(result.current.isValid).toBe(true);
  });

  it('clears the confirm-password error once the fields match after being touched', async () => {
    const { result } = await renderHook(() => useCloudBackupForm());

    await act(() => result.current.toggleEncryption());
    await act(() => result.current.setPassword('123456789012'));
    await act(() => result.current.setConfirmPassword('different'));
    await act(() => result.current.markConfirmPasswordTouched());

    expect(result.current.confirmPasswordError).toBe('Passphrases do not match');

    await act(() => result.current.setConfirmPassword('123456789012'));

    expect(result.current.confirmPasswordError).toBeUndefined();
  });

  it('clears the fields and touched flags when the screen loses focus', async () => {
    const { result } = await renderHook(() => useCloudBackupForm());

    await act(() => result.current.toggleEncryption());
    await act(() => result.current.setPassword('123456789012'));
    await act(() => result.current.setConfirmPassword('123456789012'));
    await act(() => result.current.markPasswordTouched());

    await act(() => {
      mockFocusCleanup?.();
    });

    expect(result.current.password).toBe('');
    expect(result.current.confirmPassword).toBe('');
    expect(result.current.passwordError).toBeUndefined();
  });
});
