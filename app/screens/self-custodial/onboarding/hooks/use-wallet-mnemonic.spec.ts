import {
  useBackupAccountId,
  useLoadWalletMnemonic,
  useWalletIdentity,
  useWalletMnemonic,
  useWalletMnemonicState,
} from '@app/screens/self-custodial/onboarding/hooks/use-wallet-mnemonic';
import { AccountType } from '@app/types/wallet';
import { act, renderHook, waitFor } from '@testing-library/react-native';

const mockGetMnemonicForAccount = jest.fn();
const mockUseActiveWallet = jest.fn();
const mockUseAccountRegistry = jest.fn();
const mockUseMigrationCheckpoint = jest.fn();
const mockDeriveWalletIdentityPubkey = jest.fn();
const mockReportError = jest.fn();
const mockNetwork = 'regtest';

jest.mock('@app/utils/error-logging', () => ({
  reportError: (...args: unknown[]) => mockReportError(...args),
}));

jest.mock('@app/utils/storage/secureStorage', () => ({
  __esModule: true,
  default: {
    getMnemonicForAccount: (accountId: string) => mockGetMnemonicForAccount(accountId),
  },
}));

jest.mock('@app/hooks/use-active-wallet', () => ({
  useActiveWallet: () => mockUseActiveWallet(),
}));

jest.mock('@app/hooks/use-account-registry', () => ({
  useAccountRegistry: () => mockUseAccountRegistry(),
}));

jest.mock('@app/screens/account-migration/hooks/use-migration-checkpoint-state', () => ({
  useMigrationCheckpointState: () => mockUseMigrationCheckpoint(),
}));

jest.mock('@app/self-custodial/bridge', () => ({
  ...jest.requireActual('@app/self-custodial/bridge'),
  deriveWalletIdentityPubkey: (mnemonic: string, network: string) =>
    mockDeriveWalletIdentityPubkey(mnemonic, network),
}));

jest.mock('@app/self-custodial/hooks/use-spark-network', () => ({
  useSparkNetwork: () => mockNetwork,
}));

const ACCOUNT_ID = 'self-custodial-uuid-1';
const MIGRATION_ACCOUNT_ID = 'migration-uuid-2';

const setActiveSelfCustodial = (): void => {
  mockUseActiveWallet.mockReturnValue({ isSelfCustodial: true });
  mockUseAccountRegistry.mockReturnValue({
    activeAccount: { id: ACCOUNT_ID, type: AccountType.SelfCustodial },
  });
};

const setNoActiveAccount = (): void => {
  mockUseActiveWallet.mockReturnValue({ isSelfCustodial: false });
  mockUseAccountRegistry.mockReturnValue({ activeAccount: undefined });
};

/**
 * Every step of a backup flow has to agree on which account it is acting on.
 * Mid-migration the active account is still custodial while the phrase, the
 * identity and the recovery bundle belong to the provisioned one, so reading
 * from one and writing to the other syncs a recovery bundle for an account
 * nobody backed up.
 */
describe('useBackupAccountId', () => {
  it('is the active account once it is self-custodial', async () => {
    setActiveSelfCustodial();
    mockUseMigrationCheckpoint.mockReturnValue({ accountId: MIGRATION_ACCOUNT_ID });

    const { result } = await renderHook(() => useBackupAccountId());

    // A stale checkpoint must not outrank the account the user is actually on.
    expect(result.current).toBe(ACCOUNT_ID);
  });

  it('is the provisioned account while the active one is still custodial', async () => {
    mockUseActiveWallet.mockReturnValue({ isSelfCustodial: false });
    mockUseAccountRegistry.mockReturnValue({
      activeAccount: { id: 'custodial-uuid', type: AccountType.Custodial },
    });
    mockUseMigrationCheckpoint.mockReturnValue({ accountId: MIGRATION_ACCOUNT_ID });

    const { result } = await renderHook(() => useBackupAccountId());

    expect(result.current).toBe(MIGRATION_ACCOUNT_ID);
  });

  /** useActiveWallet().isSelfCustodial also encodes SDK availability, so it
   *  reads false on the initial renders at cold start and right after an
   *  account switch. Branching on it would hand back the migration id - null
   *  here - and drop the target for a user whose SDK is merely still starting. */
  it('is the active account even while the SDK is still unavailable', async () => {
    mockUseActiveWallet.mockReturnValue({ isSelfCustodial: false });
    mockUseAccountRegistry.mockReturnValue({
      activeAccount: { id: ACCOUNT_ID, type: AccountType.SelfCustodial },
    });
    mockUseMigrationCheckpoint.mockReturnValue({ accountId: null });

    const { result } = await renderHook(() => useBackupAccountId());

    expect(result.current).toBe(ACCOUNT_ID);
  });

  it('is null when self-custodial with no active account loaded yet', async () => {
    mockUseActiveWallet.mockReturnValue({ isSelfCustodial: true });
    mockUseAccountRegistry.mockReturnValue({ activeAccount: undefined });
    mockUseMigrationCheckpoint.mockReturnValue({ accountId: null });

    const { result } = await renderHook(() => useBackupAccountId());

    expect(result.current).toBeNull();
  });

  it('is null when custodial with no migration in flight', async () => {
    setNoActiveAccount();
    mockUseMigrationCheckpoint.mockReturnValue({ accountId: null });

    const { result } = await renderHook(() => useBackupAccountId());

    expect(result.current).toBeNull();
  });
});

describe('useWalletMnemonic', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseMigrationCheckpoint.mockReturnValue({ accountId: null });
  });

  it('returns empty string when no self-custodial account is active', async () => {
    setNoActiveAccount();

    const { result } = await renderHook(() => useWalletMnemonic());

    await waitFor(() => {
      expect(result.current).toBe('');
    });
    expect(mockGetMnemonicForAccount).not.toHaveBeenCalled();
  });

  it('loads mnemonic from keychain for the active account', async () => {
    setActiveSelfCustodial();
    mockGetMnemonicForAccount.mockResolvedValue('word1 word2 word3');

    const { result } = await renderHook(() => useWalletMnemonic());

    await waitFor(() => {
      expect(result.current).toBe('word1 word2 word3');
    });
    expect(mockGetMnemonicForAccount).toHaveBeenCalledWith(ACCOUNT_ID);
  });

  it('keeps state empty when keychain returns null', async () => {
    setActiveSelfCustodial();
    mockGetMnemonicForAccount.mockResolvedValue(null);

    const { result } = await renderHook(() => useWalletMnemonic());

    await waitFor(() => {
      expect(mockGetMnemonicForAccount).toHaveBeenCalled();
    });

    expect(result.current).toBe('');
  });

  it('reads the provisioned migration account while the active account is custodial', async () => {
    setNoActiveAccount();
    mockUseMigrationCheckpoint.mockReturnValue({ accountId: MIGRATION_ACCOUNT_ID });
    mockGetMnemonicForAccount.mockResolvedValue('alpha beta gamma');

    const { result } = await renderHook(() => useWalletMnemonic());

    await waitFor(() => {
      expect(result.current).toBe('alpha beta gamma');
    });
    expect(mockGetMnemonicForAccount).toHaveBeenCalledWith(MIGRATION_ACCOUNT_ID);
  });

  it('ignores a stale migration checkpoint when a self-custodial account is active', async () => {
    setActiveSelfCustodial();
    mockUseMigrationCheckpoint.mockReturnValue({ accountId: MIGRATION_ACCOUNT_ID });
    mockGetMnemonicForAccount.mockResolvedValue('word1 word2 word3');

    const { result } = await renderHook(() => useWalletMnemonic());

    await waitFor(() => {
      expect(result.current).toBe('word1 word2 word3');
    });
    expect(mockGetMnemonicForAccount).toHaveBeenCalledWith(ACCOUNT_ID);
    expect(mockGetMnemonicForAccount).not.toHaveBeenCalledWith(MIGRATION_ACCOUNT_ID);
  });
});

describe('useLoadWalletMnemonic', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseMigrationCheckpoint.mockReturnValue({ accountId: null });
  });

  it('reads nothing until the returned loader is called', async () => {
    setActiveSelfCustodial();

    await renderHook(() => useLoadWalletMnemonic());

    expect(mockGetMnemonicForAccount).not.toHaveBeenCalled();
  });

  it("loads the active self-custodial account's phrase on demand", async () => {
    setActiveSelfCustodial();
    mockGetMnemonicForAccount.mockResolvedValue('word1 word2 word3');
    const { result } = await renderHook(() => useLoadWalletMnemonic());

    await expect(result.current()).resolves.toBe('word1 word2 word3');
    expect(mockGetMnemonicForAccount).toHaveBeenCalledWith(ACCOUNT_ID);
  });

  it('loads the provisioned migration account while the active account is custodial', async () => {
    setNoActiveAccount();
    mockUseMigrationCheckpoint.mockReturnValue({ accountId: MIGRATION_ACCOUNT_ID });
    mockGetMnemonicForAccount.mockResolvedValue('migration words');
    const { result } = await renderHook(() => useLoadWalletMnemonic());

    await expect(result.current()).resolves.toBe('migration words');
    expect(mockGetMnemonicForAccount).toHaveBeenCalledWith(MIGRATION_ACCOUNT_ID);
  });

  it('answers an empty phrase without reading when there is no account to read', async () => {
    setNoActiveAccount();
    const { result } = await renderHook(() => useLoadWalletMnemonic());

    await expect(result.current()).resolves.toBe('');
    expect(mockGetMnemonicForAccount).not.toHaveBeenCalled();
  });

  it('answers an empty phrase when the keychain holds none', async () => {
    setActiveSelfCustodial();
    mockGetMnemonicForAccount.mockResolvedValue(null);
    const { result } = await renderHook(() => useLoadWalletMnemonic());

    await expect(result.current()).resolves.toBe('');
  });
});

describe('useWalletMnemonicState', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseMigrationCheckpoint.mockReturnValue({ accountId: null });
  });

  it('reports loading until the keychain read settles', async () => {
    setActiveSelfCustodial();
    let resolveRead: (value: string) => void = () => {};
    mockGetMnemonicForAccount.mockReturnValue(
      new Promise<string>((resolve) => {
        resolveRead = resolve;
      }),
    );

    const { result } = await renderHook(() => useWalletMnemonicState());

    expect(result.current).toEqual({ mnemonic: '', loading: true });

    await act(async () => {
      resolveRead('word1 word2 word3');
    });

    await waitFor(() => {
      expect(result.current).toEqual({
        mnemonic: 'word1 word2 word3',
        loading: false,
      });
    });
  });

  /** A stored-but-empty phrase must settle to loading:false, or consumers can never tell
   *  it apart from a read still in flight and the CTA stays disabled forever. */
  it('settles with loading false when no phrase is stored', async () => {
    setActiveSelfCustodial();
    mockGetMnemonicForAccount.mockResolvedValue(null);

    const { result } = await renderHook(() => useWalletMnemonicState());

    await waitFor(() => {
      expect(result.current).toEqual({ mnemonic: '', loading: false });
    });
  });

  it('settles with loading false when there is no account to read', async () => {
    setNoActiveAccount();

    const { result } = await renderHook(() => useWalletMnemonicState());

    await waitFor(() => {
      expect(result.current).toEqual({ mnemonic: '', loading: false });
    });
    expect(mockGetMnemonicForAccount).not.toHaveBeenCalled();
  });

  it('settles with loading false when the keychain read rejects', async () => {
    setActiveSelfCustodial();
    mockGetMnemonicForAccount.mockRejectedValue(new Error('keychain locked'));

    const { result } = await renderHook(() => useWalletMnemonicState());

    await waitFor(() => {
      expect(result.current).toEqual({ mnemonic: '', loading: false });
    });
  });

  it('settles empty without reading when self-custodial has no active account yet', async () => {
    mockUseActiveWallet.mockReturnValue({ isSelfCustodial: true });
    mockUseAccountRegistry.mockReturnValue({ activeAccount: undefined });
    mockUseMigrationCheckpoint.mockReturnValue({ accountId: null });

    const { result } = await renderHook(() => useWalletMnemonicState());

    await waitFor(() => {
      expect(result.current).toEqual({ mnemonic: '', loading: false });
    });
    expect(mockGetMnemonicForAccount).not.toHaveBeenCalled();
  });

  it('does not set state when unmounted before the keychain read resolves', async () => {
    setActiveSelfCustodial();
    let resolveRead: (value: string) => void = () => {};
    mockGetMnemonicForAccount.mockReturnValue(
      new Promise<string>((resolve) => {
        resolveRead = resolve;
      }),
    );
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});

    try {
      const { result, unmount } = await renderHook(() => useWalletMnemonicState());
      await unmount();
      resolveRead('word1 word2 word3');
      await new Promise(process.nextTick);

      expect(result.current).toEqual({ mnemonic: '', loading: true });
      expect(consoleError).not.toHaveBeenCalled();
    } finally {
      consoleError.mockRestore();
    }
  });
});

describe('useWalletIdentity', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockDeriveWalletIdentityPubkey.mockResolvedValue('derived-pubkey');
  });

  it('derives the identity pubkey from the mnemonic, reporting loading until it settles', async () => {
    let resolveDerivation: (pubkey: string) => void = () => {};
    mockDeriveWalletIdentityPubkey.mockReturnValue(
      new Promise((resolve) => {
        resolveDerivation = resolve;
      }),
    );
    const { result } = await renderHook(() => useWalletIdentity('youth indicate void'));

    expect(result.current).toEqual({ pubkey: '', loading: true });

    await act(async () => {
      resolveDerivation('derived-pubkey');
    });

    await waitFor(() =>
      expect(result.current).toEqual({ pubkey: 'derived-pubkey', loading: false }),
    );
    expect(mockDeriveWalletIdentityPubkey).toHaveBeenCalledWith('youth indicate void', mockNetwork);
  });

  it('returns an empty pubkey and skips derivation while the mnemonic is empty', async () => {
    const { result } = await renderHook(() => useWalletIdentity(''));

    expect(result.current).toEqual({ pubkey: '', loading: false });
    expect(mockDeriveWalletIdentityPubkey).not.toHaveBeenCalled();
  });

  it('settles to an empty pubkey when derivation rejects, and reports it', async () => {
    const derivationError = new Error('signer failed');
    mockDeriveWalletIdentityPubkey.mockRejectedValue(derivationError);

    const { result } = await renderHook(() => useWalletIdentity('youth indicate void'));

    await waitFor(() => expect(result.current).toEqual({ pubkey: '', loading: false }));
    expect(mockReportError).toHaveBeenCalledWith('deriveWalletIdentityPubkey', derivationError);
  });

  /** The window this closes: with `loading` stored by the effect, the render that swaps the
   *  phrase still reported loading:false next to the previous wallet's pubkey, so a backup
   *  started in that frame wrote wallet B's phrase under wallet A's identity. */
  it('never pairs a phrase with the pubkey of the previous one', async () => {
    const { result, rerender } = await renderHook(({ m }: { m: string }) => useWalletIdentity(m), {
      initialProps: { m: 'youth indicate void' },
    });
    await waitFor(() =>
      expect(result.current).toEqual({ pubkey: 'derived-pubkey', loading: false }),
    );

    mockDeriveWalletIdentityPubkey.mockReturnValue(new Promise(() => {}));
    await rerender({ m: 'other mnemonic words' });

    expect(result.current).toEqual({ pubkey: '', loading: true });
  });

  it('keeps the same object identity across renders that change nothing', async () => {
    const { result, rerender } = await renderHook(({ m }: { m: string }) => useWalletIdentity(m), {
      initialProps: { m: 'youth indicate void' },
    });
    await waitFor(() => expect(result.current.pubkey).toBe('derived-pubkey'));
    const settled = result.current;

    await rerender({ m: 'youth indicate void' });

    expect(result.current).toBe(settled);
  });

  it('derives once per mnemonic and re-derives when it changes', async () => {
    const { result, rerender } = await renderHook(({ m }: { m: string }) => useWalletIdentity(m), {
      initialProps: { m: 'youth indicate void' },
    });
    await waitFor(() => expect(result.current.pubkey).toBe('derived-pubkey'));
    await rerender({ m: 'youth indicate void' });

    expect(mockDeriveWalletIdentityPubkey).toHaveBeenCalledTimes(1);

    mockDeriveWalletIdentityPubkey.mockResolvedValue('other-pubkey');
    await rerender({ m: 'other mnemonic words' });

    await waitFor(() => expect(result.current.pubkey).toBe('other-pubkey'));
    expect(mockDeriveWalletIdentityPubkey).toHaveBeenCalledTimes(2);
  });

  it('does not set state when unmounted before the derivation resolves', async () => {
    let resolveDerivation: (pubkey: string) => void = () => {};
    mockDeriveWalletIdentityPubkey.mockReturnValue(
      new Promise((resolve) => {
        resolveDerivation = resolve;
      }),
    );
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});

    try {
      const { unmount } = await renderHook(() => useWalletIdentity('youth indicate void'));
      await unmount();
      resolveDerivation('derived-pubkey');

      /** Flush the microtask queue; a state write after unmount would surface as a
       *  React act()/update warning through console.error. */
      await new Promise(process.nextTick);

      expect(consoleError).not.toHaveBeenCalled();
    } finally {
      consoleError.mockRestore();
    }
  });
});
