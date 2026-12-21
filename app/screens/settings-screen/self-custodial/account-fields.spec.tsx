import { light } from '@app/rne-theme/colors';
import theme from '@app/rne-theme/theme';
import { AccountFields } from '@app/screens/settings-screen/self-custodial/account-fields';
import { ThemeProvider } from '@rn-vui/themed';
import { fireEvent, render } from '@testing-library/react-native';

import { surfaceColor } from '../../../../__tests__/helpers/surface-color';

const mockAccountInfo = {
  identityPubkey: 'abc-pubkey',
  lightningAddress: 'user@blink.sv' as string | null,
  loading: false as boolean,
  error: null as Error | null,
};
const mockBackupStatus = { status: 'completed' as 'completed' | 'not-completed' };
const mockCopyToClipboard = jest.fn();

jest.mock('@app/self-custodial/hooks/use-self-custodial-account-info', () => ({
  useSelfCustodialAccountInfo: () => mockAccountInfo,
}));

jest.mock('@app/self-custodial/providers/backup-state', () => ({
  BackupStatus: { Completed: 'completed', NotCompleted: 'not-completed' },
  useBackupState: () => ({ backupState: mockBackupStatus }),
}));

jest.mock('@app/hooks', () => ({
  useClipboard: () => ({ copyToClipboard: mockCopyToClipboard }),
}));

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({
    LL: {
      SettingsScreen: {
        AccountInformation: {
          identityLabel: () => 'Wallet identifier',
          lightningAddressLabel: () => 'Lightning address',
          backupStatusLabel: () => 'Backup status',
          backupStatusCompleted: () => 'Completed',
          backupStatusNotCompleted: () => 'Not completed',
          loadError: () => 'Could not load account info',
        },
      },
      Accessibility: { copy: () => 'Copy' },
    },
  }),
}));

const renderFields = async () =>
  render(
    <ThemeProvider theme={theme}>
      <AccountFields />
    </ThemeProvider>,
  );

describe('AccountFields', () => {
  beforeEach(() => {
    mockAccountInfo.identityPubkey = 'abc-pubkey';
    mockAccountInfo.lightningAddress = 'user@blink.sv';
    mockAccountInfo.loading = false;
    mockAccountInfo.error = null;
    mockBackupStatus.status = 'completed';
    mockCopyToClipboard.mockClear();
  });

  it('hides the fields while account info is loading', async () => {
    mockAccountInfo.loading = true;
    const { queryByText } = await renderFields();
    expect(queryByText('Wallet identifier')).toBeNull();
    expect(queryByText('Lightning address')).toBeNull();
    expect(queryByText('Could not load account info')).toBeNull();
  });

  it('renders the error message when account info fails to load', async () => {
    mockAccountInfo.error = new Error('boom');
    const { getByText, getByTestId } = await renderFields();
    expect(getByText('Could not load account info')).toBeTruthy();
    expect(getByTestId('account-info-error')).toBeTruthy();
  });

  it('renders identity, lightning address and backup-status fields when info is loaded', async () => {
    const { getByText } = await renderFields();
    expect(getByText('Wallet identifier')).toBeTruthy();
    expect(getByText('abc-pubkey')).toBeTruthy();
    expect(getByText('Lightning address')).toBeTruthy();
    expect(getByText('user@blink.sv')).toBeTruthy();
    expect(getByText('Completed')).toBeTruthy();
  });

  it('omits the lightning address field when there is no LN address', async () => {
    mockAccountInfo.lightningAddress = null;
    const { queryByText } = await renderFields();
    expect(queryByText('Lightning address')).toBeNull();
  });

  it('maps backup-status `not-completed` to the localized label', async () => {
    mockBackupStatus.status = 'not-completed';
    const { getByText } = await renderFields();
    expect(getByText('Not completed')).toBeTruthy();
  });

  it('copies the identity pubkey when the identity copy button is pressed', async () => {
    const { getByTestId } = await renderFields();
    await fireEvent.press(getByTestId('account-info-identity-copy'));
    expect(mockCopyToClipboard).toHaveBeenCalledWith({ content: 'abc-pubkey' });
  });

  it('names each copy button, so a screen reader or an E2E flow can find it', async () => {
    const { getAllByLabelText, getByTestId } = await renderFields();
    expect(getAllByLabelText('Copy')).toEqual([
      getByTestId('account-info-identity-copy'),
      getByTestId('account-info-lightning-address-copy'),
    ]);
  });

  it('copies the lightning address when the LN copy button is pressed', async () => {
    const { getByTestId } = await renderFields();
    await fireEvent.press(getByTestId('account-info-lightning-address-copy'));
    expect(mockCopyToClipboard).toHaveBeenCalledWith({ content: 'user@blink.sv' });
  });

  /** A field with a copy button is a press target and keeps surfaceInteractive;
   *  backup status has nothing to press, so it takes the surfaceStatic (blink-wip#1871). */
  it('keeps the copyable fields surfaceInteractive and paints backup status surfaceStatic', async () => {
    const { getByText } = await renderFields();
    expect(surfaceColor(getByText('abc-pubkey'))).toBe(light.surfaceInteractive);
    expect(surfaceColor(getByText('user@blink.sv'))).toBe(light.surfaceInteractive);
    expect(surfaceColor(getByText('Completed'))).toBe(light.surfaceStatic);
  });
});
