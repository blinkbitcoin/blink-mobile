import { i18nObject } from '@app/i18n/i18n-util';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import { MigrationDollarBalanceAlertScreen } from '@app/screens/account-migration/to-non-custodial/dollar-balance-alert-screen';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { flushEffects } from '../../../../__tests__/helpers/flush-effects';
import { ContextForScreen } from '../../../../__tests__/screens/helper';

loadLocale('en');
const LL = i18nObject('en');

const mockNavigate = jest.fn();

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate }),
}));

const renderScreen = () =>
  render(
    <ContextForScreen>
      <MigrationDollarBalanceAlertScreen />
    </ContextForScreen>,
  );

describe('MigrationDollarBalanceAlertScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    loadLocale('en');
  });

  it('renders the warning hero, title, body and Got it', async () => {
    await renderScreen();
    await flushEffects();

    const alertLL = LL.AccountMigration.dollarBalanceAlert;
    expect(screen.getByTestId('icon-warning')).toBeTruthy();
    expect(screen.getByText(alertLL.title())).toBeTruthy();
    expect(screen.getByText(alertLL.body())).toBeTruthy();
    expect(screen.getByText(alertLL.cta())).toBeTruthy();
  });

  it('reads the row to a screen reader as the sentence, not its test id', async () => {
    await renderScreen();
    await flushEffects();

    expect(screen.getByTestId('migration-dollar-balance-alert-row').props.accessibilityLabel).toBe(
      LL.AccountMigration.dollarBalanceAlert.body(),
    );
  });

  it('continues to keep-receiving on Got it', async () => {
    await renderScreen();
    await flushEffects();

    await fireEvent.press(screen.getByTestId('migration-dollar-balance-alert-cta'));

    expect(mockNavigate).toHaveBeenCalledWith('accountMigrationKeepReceiving');
  });
});
