import { i18nObject } from '@app/i18n/i18n-util';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import { BackupPhraseSecurityChecks } from '@app/screens/self-custodial/onboarding/manual-backup/backup-phrase-security-checks';
import { fireEvent, render } from '@testing-library/react-native';
import { flushEffects } from '../../../../../__tests__/helpers/flush-effects';
import { ContextForScreen } from '../../../../../__tests__/screens/helper';

jest.mock('@app/components/icon-hero', () => {
  const { Text } = jest.requireActual('react-native');
  return {
    IconHero: ({ title }: { title: string }) => <Text>{title}</Text>,
  };
});

loadLocale('en');
const LL = i18nObject('en');

describe('BackupPhraseSecurityChecks', () => {
  it('renders the title and only the first checkbox on mount', async () => {
    const { getByText, queryByText } = await render(
      <ContextForScreen>
        <BackupPhraseSecurityChecks onContinue={jest.fn()} />
      </ContextForScreen>,
    );
    await flushEffects();

    expect(getByText(LL.BackupScreen.ManualBackup.Alerts.title())).toBeTruthy();
    expect(getByText(LL.BackupScreen.ManualBackup.Alerts.check1())).toBeTruthy();
    expect(queryByText(LL.BackupScreen.ManualBackup.Alerts.check2())).toBeNull();
    expect(queryByText(LL.BackupScreen.ManualBackup.Alerts.check3())).toBeNull();
  });

  it('reveals the second checkbox after checking the first', async () => {
    const { getByText } = await render(
      <ContextForScreen>
        <BackupPhraseSecurityChecks onContinue={jest.fn()} />
      </ContextForScreen>,
    );
    await flushEffects();

    await fireEvent.press(getByText(LL.BackupScreen.ManualBackup.Alerts.check1()));
    expect(getByText(LL.BackupScreen.ManualBackup.Alerts.check2())).toBeTruthy();
  });

  it('reveals the third checkbox after checking the second', async () => {
    const { getByText } = await render(
      <ContextForScreen>
        <BackupPhraseSecurityChecks onContinue={jest.fn()} />
      </ContextForScreen>,
    );
    await flushEffects();

    await fireEvent.press(getByText(LL.BackupScreen.ManualBackup.Alerts.check1()));
    await fireEvent.press(getByText(LL.BackupScreen.ManualBackup.Alerts.check2()));
    expect(getByText(LL.BackupScreen.ManualBackup.Alerts.check3())).toBeTruthy();
  });

  it('does not call onContinue while any checkbox is unchecked', async () => {
    const onContinue = jest.fn();
    const { getByText } = await render(
      <ContextForScreen>
        <BackupPhraseSecurityChecks onContinue={onContinue} />
      </ContextForScreen>,
    );
    await flushEffects();

    await fireEvent.press(getByText(LL.common.continue()));
    expect(onContinue).not.toHaveBeenCalled();
  });

  it('calls onContinue exactly once when all three checkboxes are checked', async () => {
    const onContinue = jest.fn();
    const { getByText } = await render(
      <ContextForScreen>
        <BackupPhraseSecurityChecks onContinue={onContinue} />
      </ContextForScreen>,
    );
    await flushEffects();

    await fireEvent.press(getByText(LL.BackupScreen.ManualBackup.Alerts.check1()));
    await fireEvent.press(getByText(LL.BackupScreen.ManualBackup.Alerts.check2()));
    await fireEvent.press(getByText(LL.BackupScreen.ManualBackup.Alerts.check3()));

    await fireEvent.press(getByText(LL.common.continue()));
    expect(onContinue).toHaveBeenCalledTimes(1);
  });

  it('keeps already-revealed checkboxes visible after toggling an earlier one off', async () => {
    const { getByText } = await render(
      <ContextForScreen>
        <BackupPhraseSecurityChecks onContinue={jest.fn()} />
      </ContextForScreen>,
    );
    await flushEffects();

    await fireEvent.press(getByText(LL.BackupScreen.ManualBackup.Alerts.check1()));
    await fireEvent.press(getByText(LL.BackupScreen.ManualBackup.Alerts.check2()));
    await fireEvent.press(getByText(LL.BackupScreen.ManualBackup.Alerts.check1()));

    expect(getByText(LL.BackupScreen.ManualBackup.Alerts.check2())).toBeTruthy();
    expect(getByText(LL.BackupScreen.ManualBackup.Alerts.check3())).toBeTruthy();
  });

  it('re-enables the Continue button after re-checking the toggled-off box, and onContinue fires (Bug guard)', async () => {
    const onContinue = jest.fn();
    const { getByText } = await render(
      <ContextForScreen>
        <BackupPhraseSecurityChecks onContinue={onContinue} />
      </ContextForScreen>,
    );
    await flushEffects();

    await fireEvent.press(getByText(LL.BackupScreen.ManualBackup.Alerts.check1()));
    await fireEvent.press(getByText(LL.BackupScreen.ManualBackup.Alerts.check2()));
    await fireEvent.press(getByText(LL.BackupScreen.ManualBackup.Alerts.check3()));
    await fireEvent.press(getByText(LL.BackupScreen.ManualBackup.Alerts.check1()));
    await fireEvent.press(getByText(LL.common.continue()));
    expect(onContinue).not.toHaveBeenCalled();

    await fireEvent.press(getByText(LL.BackupScreen.ManualBackup.Alerts.check1()));
    await fireEvent.press(getByText(LL.common.continue()));
    expect(onContinue).toHaveBeenCalledTimes(1);
  });
});
