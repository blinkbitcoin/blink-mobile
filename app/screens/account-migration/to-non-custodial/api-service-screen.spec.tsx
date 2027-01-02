import { i18nObject } from '@app/i18n/i18n-util';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import { MigrationApiServiceScreen } from '@app/screens/account-migration/to-non-custodial/api-service-screen';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Linking } from 'react-native';
import { flushEffects } from '../../../../__tests__/helpers/flush-effects';
import { ContextForScreen } from '../../../../__tests__/screens/helper';

loadLocale('en');
const LL = i18nObject('en');

jest.mock('@app/config/feature-flags-context', () => ({
  ...jest.requireActual('@app/config/feature-flags-context'),
  useRemoteConfig: () => ({ supportEmailAddress: 'support@blink.sv' }),
}));

const mockOnContinue = jest.fn();

const renderScreen = async (onClose?: () => void) =>
  render(
    <ContextForScreen>
      <MigrationApiServiceScreen onContinue={mockOnContinue} onClose={onClose} />
    </ContextForScreen>,
  );

describe('MigrationApiServiceScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    loadLocale('en');
    jest.spyOn(Linking, 'openURL').mockImplementation(() => Promise.resolve());
  });

  it('renders the key hero, title, body and both actions', async () => {
    await renderScreen();
    await flushEffects();

    expect(screen.getByTestId('icon-key-outline')).toBeTruthy();
    expect(screen.getByText(LL.AccountMigration.apiServiceTitle())).toBeTruthy();
    expect(screen.getByText(LL.AccountMigration.apiServiceBody())).toBeTruthy();
    expect(screen.getByText(LL.AccountMigration.apiServiceContactCta())).toBeTruthy();
    expect(screen.getByText(LL.AccountMigration.apiServiceContinueCta())).toBeTruthy();
  });

  it('offers continuing the migration first and Contact us below it', async () => {
    await renderScreen();
    await flushEffects();

    const [firstAction, secondAction] = screen.getAllByRole('button');

    expect(firstAction.props.testID).toBe('migration-api-continue-cta');
    expect(secondAction.props.testID).toBe('migration-api-contact-cta');
  });

  it('opens the support email when Contact us is pressed', async () => {
    await renderScreen();
    await flushEffects();

    await fireEvent.press(screen.getByText(LL.AccountMigration.apiServiceContactCta()));

    await waitFor(() => expect(Linking.openURL).toHaveBeenCalledWith('mailto:support@blink.sv'));
  });

  it('acknowledges the warning when the migration is continued', async () => {
    await renderScreen();
    await flushEffects();

    await fireEvent.press(screen.getByText(LL.AccountMigration.apiServiceContinueCta()));

    expect(mockOnContinue).toHaveBeenCalled();
  });

  it('exits through the close button when a close action is provided', async () => {
    const onClose = jest.fn();
    await renderScreen(onClose);
    await flushEffects();

    await fireEvent.press(screen.getByTestId('migration-api-close'));

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('hides the close button without a close action', async () => {
    await renderScreen();
    await flushEffects();

    expect(screen.queryByTestId('migration-api-close')).toBeNull();
  });
});
