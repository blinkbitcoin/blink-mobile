import { readFileSync } from 'node:fs';
import { i18nObject } from '@app/i18n/i18n-util';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import { ViewBackupSecurityChecksScreen } from '@app/screens/self-custodial/onboarding/manual-backup/view-backup-security-checks-screen';
import { fireEvent, render } from '@testing-library/react-native';
import { flushEffects } from '../../../../../__tests__/helpers/flush-effects';
import { ContextForScreen } from '../../../../../__tests__/screens/helper';

const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate }),
}));

jest.mock('@app/components/icon-hero', () => {
  const { Text } = jest.requireActual('react-native');
  return {
    IconHero: ({ title }: { title: string }) => <Text>{title}</Text>,
  };
});

loadLocale('en');
const LL = i18nObject('en');

const renderScreen = async () =>
  render(
    <ContextForScreen>
      <ViewBackupSecurityChecksScreen />
    </ContextForScreen>,
  );

const tickAllChecks = async (getByText: Awaited<ReturnType<typeof render>>['getByText']) => {
  await fireEvent.press(getByText(LL.BackupScreen.ManualBackup.Alerts.check1()));
  await fireEvent.press(getByText(LL.BackupScreen.ManualBackup.Alerts.check2()));
  await fireEvent.press(getByText(LL.BackupScreen.ManualBackup.Alerts.check3()));
};

describe('ViewBackupSecurityChecksScreen (Settings flow)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('renders the same alerts content as the onboarding flow (shared component)', async () => {
    const { getByText } = await renderScreen();
    await flushEffects();
    expect(getByText(LL.BackupScreen.ManualBackup.Alerts.title())).toBeTruthy();
    expect(getByText(LL.BackupScreen.ManualBackup.Alerts.check1())).toBeTruthy();
  });

  it('does not depend on the migration-checkpoint hook, a responsibility of the onboarding screen alone', () => {
    /** Static guarantee: the screen source must not pull in `@app/screens/account-migration/hooks`. */
    const source = readFileSync(
      require.resolve(
        '@app/screens/self-custodial/onboarding/manual-backup/view-backup-security-checks-screen',
      ),
      'utf8',
    );
    expect(source).not.toContain('account-migration');
    expect(source).not.toContain('useMigrationCheckpoint');
  });

  it('is registered in root-navigator under the matching route name, since a missing registration would crash the Settings entry at runtime with no compile error', () => {
    const navigatorSource = readFileSync(require.resolve('@app/navigation/root-navigator'), 'utf8');
    expect(navigatorSource).toContain('ViewBackupSecurityChecksScreen');
    expect(navigatorSource).toContain('name="selfCustodialViewBackupSecurityChecks"');
  });

  it('Continue does not navigate while any check is missing', async () => {
    const { getByText } = await renderScreen();
    await flushEffects();
    await fireEvent.press(getByText(LL.common.continue()));
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('Continue navigates to the Settings view-phrase screen (no PhraseStep) once all three are checked', async () => {
    const { getByText } = await renderScreen();
    await flushEffects();
    await tickAllChecks(getByText);
    await fireEvent.press(getByText(LL.common.continue()));
    expect(mockNavigate).toHaveBeenCalledWith('selfCustodialViewBackupPhrase');
  });

  it('never navigates to the onboarding phrase screen, keeping onboarding separate from the Settings flow', async () => {
    const { getByText } = await renderScreen();
    await flushEffects();
    await tickAllChecks(getByText);
    await fireEvent.press(getByText(LL.common.continue()));
    expect(mockNavigate).not.toHaveBeenCalledWith('selfCustodialBackupPhrase', expect.anything());
  });
});
