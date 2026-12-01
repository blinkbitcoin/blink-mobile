import { useI18nContext } from '@app/i18n/i18n-react';

import { useFocusEffect } from '@react-navigation/native';
import { useCallback, useMemo, useState } from 'react';

import { validateCloudBackupForm } from '../cloud-backup-validation';

export const useCloudBackupForm = () => {
  const { LL } = useI18nContext();
  const [isEncrypted, setIsEncrypted] = useState(false);
  const [password, setPasswordValue] = useState('');
  const [confirmPassword, setConfirmPasswordValue] = useState('');
  const [passwordTouched, setPasswordTouched] = useState(false);
  const [confirmPasswordTouched, setConfirmPasswordTouched] = useState(false);

  useFocusEffect(
    useCallback(() => {
      return () => {
        setPasswordValue('');
        setConfirmPasswordValue('');
        setPasswordTouched(false);
        setConfirmPasswordTouched(false);
      };
    }, []),
  );

  const toggleEncryption = useCallback(() => {
    setIsEncrypted((prev) => !prev);
    setPasswordValue('');
    setConfirmPasswordValue('');
    setPasswordTouched(false);
    setConfirmPasswordTouched(false);
  }, []);

  const markPasswordTouched = useCallback(() => {
    setPasswordTouched(true);
  }, []);

  const markConfirmPasswordTouched = useCallback(() => {
    setConfirmPasswordTouched(true);
  }, []);

  const setPassword = useCallback((value: string) => {
    setPasswordValue(value);
    if (!value) setPasswordTouched(false);
  }, []);

  const setConfirmPassword = useCallback((value: string) => {
    setConfirmPasswordValue(value);
    if (!value) setConfirmPasswordTouched(false);
  }, []);

  const { shouldShowPasswordError, shouldShowConfirmPasswordError, isValid } = useMemo(
    () =>
      validateCloudBackupForm({
        isEncrypted,
        password,
        confirmPassword,
        passwordTouched,
        confirmPasswordTouched,
      }),
    [isEncrypted, password, confirmPassword, passwordTouched, confirmPasswordTouched],
  );

  const passwordError = shouldShowPasswordError
    ? LL.BackupScreen.CloudBackup.passwordTooShort()
    : undefined;
  const confirmPasswordError = shouldShowConfirmPasswordError
    ? LL.BackupScreen.CloudBackup.passwordMismatch()
    : undefined;

  return {
    isEncrypted,
    password,
    confirmPassword,
    toggleEncryption,
    setPassword,
    setConfirmPassword,
    markPasswordTouched,
    markConfirmPasswordTouched,
    passwordError,
    confirmPasswordError,
    isValid,
  };
};
