import { AccountType } from '@app/types/wallet';
import { act, render } from '@testing-library/react-native';

const mockSettingsRow = jest.fn((_props: Record<string, unknown>) => null);
jest.mock('@app/screens/settings-screen/row', () => ({
  get SettingsRow() {
    return mockSettingsRow;
  },
}));

const mockScModal = jest.fn((_props: Record<string, unknown>) => null);
jest.mock('@app/screens/settings-screen/self-custodial/set-lightning-address-modal', () => ({
  get SetSelfCustodialLightningAddressModal() {
    return mockScModal;
  },
}));

const mockCustodialModal = jest.fn((_props: Record<string, unknown>) => null);
jest.mock('@app/components/set-lightning-address-modal', () => ({
  get SetLightningAddressModal() {
    return mockCustodialModal;
  },
}));

const mockBackupRequiredModal = jest.fn((_props: Record<string, unknown>) => null);
jest.mock('@app/components/backup-required-modal', () => ({
  get BackupRequiredModal() {
    return mockBackupRequiredModal;
  },
}));

let mockBackupStatus = 'completed';
jest.mock('@app/self-custodial/providers/backup-state', () => ({
  BackupStatus: { None: 'none', Pending: 'pending', Completed: 'completed' },
  useBackupState: () => ({ backupState: { status: mockBackupStatus, method: null } }),
}));

let mockIsAnonMode = false;
jest.mock('@app/self-custodial/hooks/use-self-custodial-account-mode', () => ({
  useSelfCustodialAccountMode: () => ({ isAnonMode: mockIsAnonMode }),
}));

jest.mock('@app/components/atomic/blink-icon', () => ({
  BlinkIcon: () => null,
}));

const mockUseAccountRegistry = jest.fn();
jest.mock('@app/hooks/use-account-registry', () => ({
  useAccountRegistry: () => mockUseAccountRegistry(),
}));

const mockUseSelfCustodialWallet = jest.fn();
jest.mock('@app/self-custodial/providers/wallet', () => ({
  useSelfCustodialWallet: () => mockUseSelfCustodialWallet(),
}));

const mockCopyToClipboard = jest.fn();
jest.mock('@app/hooks', () => ({
  useAppConfig: () => ({
    appConfig: { blinkInstance: { lnAddressHostname: 'blink.sv' } },
  }),
  useClipboard: () => ({ copyToClipboard: mockCopyToClipboard }),
}));

jest.mock('@app/graphql/is-authed-context', () => ({ useIsAuthed: () => true }));
const mockSettingsScreenQuery = jest.fn();
jest.mock('@app/graphql/generated', () => ({
  useSettingsScreenQuery: () => mockSettingsScreenQuery(),
}));

jest.mock('@rn-vui/themed', () => ({
  useTheme: () => ({ theme: { colors: { primary: '#fc5805' } } }),
}));

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({
    LL: {
      SettingsScreen: {
        createAddress: () => 'Create Lightning address',
        addressDisabled: () => '(disabled)',
      },
      BlinkAddressScreen: { copiedLightningAddressToClipboard: () => 'Copied' },
    },
  }),
}));

import { AccountLNAddress } from '@app/screens/settings-screen/settings/account-ln-address';

const lastRowProps = (): Record<string, unknown> =>
  (mockSettingsRow.mock.calls.at(-1)?.[0] ?? {}) as Record<string, unknown>;

const SC_ADDRESS = 'alice@staging.blink.sv';

describe('AccountLNAddress (self-custodial)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockBackupStatus = 'completed';
    mockIsAnonMode = false;
    mockSettingsScreenQuery.mockReturnValue({ data: undefined, loading: false });
    mockUseAccountRegistry.mockReturnValue({
      activeAccount: { id: 'sc-1', type: AccountType.SelfCustodial },
      selfCustodialEntries: [],
    });
  });

  it('prompts to create an address and opens the modal when none is registered', async () => {
    mockUseSelfCustodialWallet.mockReturnValue({ lightningAddress: null });

    await render(<AccountLNAddress />);

    expect(lastRowProps().title).toBe('Create Lightning address');
    expect(lastRowProps().rightIcon).toBeUndefined();
    expect(mockScModal.mock.calls.at(-1)?.[0]?.isVisible).toBe(false);

    await act(() => (lastRowProps().action as () => void)());

    expect(mockScModal.mock.calls.at(-1)?.[0]?.isVisible).toBe(true);
    expect(mockCopyToClipboard).not.toHaveBeenCalled();
  });

  /** Incognito cannot receive, so the row says so beside the address it still shows. */
  it('marks the address disabled in Incognito', async () => {
    mockUseSelfCustodialWallet.mockReturnValue({ lightningAddress: SC_ADDRESS });
    mockIsAnonMode = true;

    await render(<AccountLNAddress />);

    expect(lastRowProps().title).toBe(`${SC_ADDRESS} (disabled)`);
  });

  /** The suffix is a label, not part of the address: copying it would hand the user a
   *  string no wallet can pay, so the disabled row offers no copy at all. */
  it('never copies the disabled label in Incognito', async () => {
    mockUseSelfCustodialWallet.mockReturnValue({ lightningAddress: SC_ADDRESS });
    mockIsAnonMode = true;

    await render(<AccountLNAddress />);

    expect(lastRowProps().rightIcon).toBeUndefined();

    await act(() => (lastRowProps().action as () => void)());

    expect(mockCopyToClipboard).not.toHaveBeenCalled();
  });

  /** Nothing to disable, so the suffix must not turn the create prompt into a lie. */
  it('leaves the create prompt untouched in Incognito when no address exists', async () => {
    mockUseSelfCustodialWallet.mockReturnValue({ lightningAddress: null });
    mockIsAnonMode = true;

    await render(<AccountLNAddress />);

    expect(lastRowProps().title).toBe('Create Lightning address');
  });

  /** Registering an address is the very thing Incognito withholds: publishing one would
   *  hand the LNURL server the identity the mode exists to keep back. */
  it('refuses to open the registration modal in Incognito', async () => {
    mockUseSelfCustodialWallet.mockReturnValue({ lightningAddress: null });
    mockIsAnonMode = true;

    await render(<AccountLNAddress />);

    await act(() => (lastRowProps().action as () => void)());

    expect(mockScModal.mock.calls.at(-1)?.[0]?.isVisible).toBe(false);
    expect(mockBackupRequiredModal).not.toHaveBeenCalled();
  });

  it('shows the registered address and copies it on press', async () => {
    mockUseSelfCustodialWallet.mockReturnValue({ lightningAddress: SC_ADDRESS });

    await render(<AccountLNAddress />);

    expect(lastRowProps().title).toBe(SC_ADDRESS);
    expect(lastRowProps().rightIcon).toBeTruthy();

    await act(() => (lastRowProps().action as () => void)());

    expect(mockCopyToClipboard).toHaveBeenCalledWith(
      expect.objectContaining({ content: SC_ADDRESS }),
    );
    expect(mockScModal.mock.calls.at(-1)?.[0]?.isVisible).toBe(false);
  });

  it('opens the backup-required modal instead of the create modal when backup is not completed', async () => {
    mockBackupStatus = 'none';
    mockUseSelfCustodialWallet.mockReturnValue({ lightningAddress: null });

    await render(<AccountLNAddress />);

    expect(lastRowProps().title).toBe('Create Lightning address');
    expect(mockBackupRequiredModal.mock.calls.at(-1)?.[0]?.isVisible).toBe(false);

    await act(() => (lastRowProps().action as () => void)());

    expect(mockBackupRequiredModal.mock.calls.at(-1)?.[0]?.isVisible).toBe(true);
    expect(mockScModal).not.toHaveBeenCalled();
    expect(mockCopyToClipboard).not.toHaveBeenCalled();
  });

  it('also gates address creation while the backup is still pending', async () => {
    mockBackupStatus = 'pending';
    mockUseSelfCustodialWallet.mockReturnValue({ lightningAddress: null });

    await render(<AccountLNAddress />);

    await act(() => (lastRowProps().action as () => void)());

    expect(mockBackupRequiredModal.mock.calls.at(-1)?.[0]?.isVisible).toBe(true);
    expect(mockScModal).not.toHaveBeenCalled();
  });

  it('closes the backup-required modal through its onClose prop', async () => {
    mockBackupStatus = 'none';
    mockUseSelfCustodialWallet.mockReturnValue({ lightningAddress: null });

    await render(<AccountLNAddress />);

    await act(() => (lastRowProps().action as () => void)());
    expect(mockBackupRequiredModal.mock.calls.at(-1)?.[0]?.isVisible).toBe(true);

    const onClose = mockBackupRequiredModal.mock.calls.at(-1)?.[0]?.onClose;
    expect(onClose).toBeInstanceOf(Function);
    await act(() => (onClose as () => void)());

    expect(mockBackupRequiredModal.mock.calls.at(-1)?.[0]?.isVisible).toBe(false);
  });

  it('still copies an existing address on press when backup is not completed', async () => {
    mockBackupStatus = 'none';
    mockUseSelfCustodialWallet.mockReturnValue({ lightningAddress: SC_ADDRESS });

    await render(<AccountLNAddress />);

    await act(() => (lastRowProps().action as () => void)());

    expect(mockCopyToClipboard).toHaveBeenCalledWith(
      expect.objectContaining({ content: SC_ADDRESS }),
    );
    expect(mockBackupRequiredModal.mock.calls.at(-1)?.[0]?.isVisible).toBe(false);
  });

  it('shows the persisted address (not the set prompt) while the live address is still resolving', async () => {
    mockUseSelfCustodialWallet.mockReturnValue({ lightningAddress: null });
    mockUseAccountRegistry.mockReturnValue({
      activeAccount: { id: 'sc-1', type: AccountType.SelfCustodial },
      selfCustodialEntries: [{ id: 'sc-1', lightningAddress: SC_ADDRESS }],
    });

    await render(<AccountLNAddress />);

    expect(lastRowProps().title).toBe(SC_ADDRESS);
    expect(lastRowProps().rightIcon).toBeTruthy();
  });
});

describe('AccountLNAddress (custodial)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    // an incomplete backup must never gate the custodial flow
    mockBackupStatus = 'none';
    mockUseSelfCustodialWallet.mockReturnValue({ lightningAddress: null });
    mockUseAccountRegistry.mockReturnValue({
      activeAccount: { id: 'cust-1', type: AccountType.Custodial },
    });
  });

  it('prompts to create an address and opens the custodial modal when there is no username', async () => {
    mockSettingsScreenQuery.mockReturnValue({
      data: { me: { username: null } },
      loading: false,
    });

    await render(<AccountLNAddress />);

    expect(lastRowProps().title).toBe('Create Lightning address');
    expect(lastRowProps().rightIcon).toBeUndefined();
    expect(mockCustodialModal.mock.calls.at(-1)?.[0]?.isVisible).toBe(false);

    await act(() => (lastRowProps().action as () => void)());

    expect(mockCustodialModal.mock.calls.at(-1)?.[0]?.isVisible).toBe(true);
    expect(mockBackupRequiredModal).not.toHaveBeenCalled();
    expect(mockCopyToClipboard).not.toHaveBeenCalled();
  });

  it('shows the username@host address and copies it on press', async () => {
    mockSettingsScreenQuery.mockReturnValue({
      data: { me: { username: 'bob' } },
      loading: false,
    });

    await render(<AccountLNAddress />);

    expect(lastRowProps().title).toBe('bob@blink.sv');
    expect(lastRowProps().rightIcon).toBeTruthy();

    await act(() => (lastRowProps().action as () => void)());

    expect(mockCopyToClipboard).toHaveBeenCalledWith(
      expect.objectContaining({ content: 'bob@blink.sv' }),
    );
  });
});
