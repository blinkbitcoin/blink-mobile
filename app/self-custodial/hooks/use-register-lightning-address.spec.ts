import { SetUsernameError } from '@app/components/set-lightning-address-modal/username-validation';
import { useRegisterLightningAddress } from '@app/self-custodial/hooks/use-register-lightning-address';
import { Network } from '@breeztech/breez-sdk-spark-react-native';
import { act, renderHook } from '@testing-library/react-native';

const mockCheckAvailable = jest.fn();
const mockRegister = jest.fn();
jest.mock('@app/self-custodial/bridge', () => ({
  checkLightningAddressAvailable: (...args: unknown[]) => mockCheckAvailable(...args),
  registerLightningAddress: (...args: unknown[]) => mockRegister(...args),
}));

const mockUpdateAccount = jest.fn();
let mockSdk: unknown = { id: 'sdk' };
jest.mock('@app/self-custodial/providers/wallet', () => ({
  useSelfCustodialWallet: () => ({
    sdk: mockSdk,
    updateCurrentSelfCustodialAccount: mockUpdateAccount,
  }),
}));

let mockNetwork: Network = Network.Regtest;
jest.mock('@app/self-custodial/hooks/use-spark-network', () => ({
  useSparkNetwork: () => mockNetwork,
}));

let mockBackupStatus = 'completed';
jest.mock('@app/self-custodial/providers/backup-state', () => ({
  BackupStatus: { None: 'none', Pending: 'pending', Completed: 'completed' },
  useBackupState: () => ({ backupState: { status: mockBackupStatus, method: null } }),
}));

/** Set by a test to have the next failure read as a network error. */
let mockIsNetworkFailure = false;
jest.mock('@app/self-custodial/sdk-error', () => {
  const actual = jest.requireActual('@app/self-custodial/sdk-error');
  return {
    ...actual,
    classifySdkError: (err: unknown) =>
      mockIsNetworkFailure
        ? actual.SelfCustodialErrorCode.NetworkError
        : actual.classifySdkError(err),
  };
});

const FAKE_SDK = { id: 'sdk' };

describe('useRegisterLightningAddress', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockSdk = FAKE_SDK;
    mockNetwork = Network.Regtest;
    mockBackupStatus = 'completed';
    mockCheckAvailable.mockResolvedValue(true);
    mockRegister.mockResolvedValue({ lightningAddress: 'alice@staging.blink.sv' });
    mockUpdateAccount.mockResolvedValue(undefined);
    mockIsNetworkFailure = false;
  });

  it('registers a valid available username, refreshes the account and reports success', async () => {
    const onRegistered = jest.fn();
    const { result } = await renderHook(() => useRegisterLightningAddress(onRegistered));

    await act(() => result.current.setLnAddress('alice'));
    await act(async () => {
      await result.current.register();
    });

    expect(mockCheckAvailable).toHaveBeenCalledWith(FAKE_SDK, 'alice');
    expect(mockRegister).toHaveBeenCalledWith(FAKE_SDK, 'alice', 'staging.blink.sv');
    expect(mockUpdateAccount).toHaveBeenCalledTimes(1);
    expect(onRegistered).toHaveBeenCalledTimes(1);
    expect(result.current.error).toBeUndefined();
    expect(result.current.loading).toBe(false);
  });

  /** The domain the wallet connected with, whatever the developer outage switch says
   *  now: the description names it, and the server checks it. */
  it('registers with the domain of the network the wallet runs on', async () => {
    mockNetwork = Network.Mainnet;
    const { result } = await renderHook(() => useRegisterLightningAddress(jest.fn()));

    await act(() => result.current.setLnAddress('alice'));
    await act(async () => {
      await result.current.register();
    });

    expect(mockRegister).toHaveBeenCalledWith(FAKE_SDK, 'alice', 'blink.sv');
  });

  it('surfaces a validation error and never touches the SDK for an invalid username', async () => {
    const onRegistered = jest.fn();
    const { result } = await renderHook(() => useRegisterLightningAddress(onRegistered));

    await act(() => result.current.setLnAddress('ab'));
    await act(async () => {
      await result.current.register();
    });

    expect(result.current.error).toBe(SetUsernameError.TOO_SHORT);
    expect(mockCheckAvailable).not.toHaveBeenCalled();
    expect(mockRegister).not.toHaveBeenCalled();
    expect(onRegistered).not.toHaveBeenCalled();
  });

  it('refuses to register when the backup is not completed', async () => {
    mockBackupStatus = 'none';
    const onRegistered = jest.fn();
    const { result } = await renderHook(() => useRegisterLightningAddress(onRegistered));

    await act(() => result.current.setLnAddress('alice'));
    await act(async () => {
      await result.current.register();
    });

    expect(result.current.error).toBe(SetUsernameError.BACKUP_REQUIRED);
    expect(mockCheckAvailable).not.toHaveBeenCalled();
    expect(mockRegister).not.toHaveBeenCalled();
    expect(onRegistered).not.toHaveBeenCalled();
    expect(result.current.loading).toBe(false);
  });

  it('refuses to register while the backup is still pending', async () => {
    mockBackupStatus = 'pending';
    const { result } = await renderHook(() => useRegisterLightningAddress(jest.fn()));

    await act(() => result.current.setLnAddress('alice'));
    await act(async () => {
      await result.current.register();
    });

    expect(result.current.error).toBe(SetUsernameError.BACKUP_REQUIRED);
    expect(mockRegister).not.toHaveBeenCalled();
  });

  it('reports an unknown error when the SDK is not connected', async () => {
    mockSdk = null;
    const { result } = await renderHook(() => useRegisterLightningAddress(jest.fn()));

    await act(() => result.current.setLnAddress('alice'));
    await act(async () => {
      await result.current.register();
    });

    expect(result.current.error).toBe(SetUsernameError.UNKNOWN_ERROR);
    expect(mockCheckAvailable).not.toHaveBeenCalled();
  });

  it('reports address-unavailable and does not register when the username is taken', async () => {
    mockCheckAvailable.mockResolvedValue(false);
    const onRegistered = jest.fn();
    const { result } = await renderHook(() => useRegisterLightningAddress(onRegistered));

    await act(() => result.current.setLnAddress('alice'));
    await act(async () => {
      await result.current.register();
    });

    expect(result.current.error).toBe(SetUsernameError.ADDRESS_UNAVAILABLE);
    expect(mockRegister).not.toHaveBeenCalled();
    expect(onRegistered).not.toHaveBeenCalled();
    expect(result.current.loading).toBe(false);
  });

  it('says the server could not be reached when registration fails on the network', async () => {
    mockRegister.mockRejectedValue(new Error('connection reset'));
    mockIsNetworkFailure = true;
    const onRegistered = jest.fn();
    const { result } = await renderHook(() => useRegisterLightningAddress(onRegistered));

    await act(() => result.current.setLnAddress('alice'));
    await act(async () => {
      await result.current.register();
    });

    expect(result.current.error).toBe(SetUsernameError.SERVER_UNREACHABLE);
    expect(onRegistered).not.toHaveBeenCalled();
  });

  it('reports an unknown error when registration throws', async () => {
    mockRegister.mockRejectedValue(new Error('server down'));
    const onRegistered = jest.fn();
    const { result } = await renderHook(() => useRegisterLightningAddress(onRegistered));

    await act(() => result.current.setLnAddress('alice'));
    await act(async () => {
      await result.current.register();
    });

    expect(result.current.error).toBe(SetUsernameError.UNKNOWN_ERROR);
    expect(onRegistered).not.toHaveBeenCalled();
    expect(result.current.loading).toBe(false);
  });

  it('clears a previous error when the username is edited', async () => {
    const { result } = await renderHook(() => useRegisterLightningAddress(jest.fn()));

    await act(() => result.current.setLnAddress('ab'));
    await act(async () => {
      await result.current.register();
    });
    expect(result.current.error).toBe(SetUsernameError.TOO_SHORT);

    await act(() => result.current.setLnAddress('alice'));

    expect(result.current.error).toBeUndefined();
  });

  it('surfaces the invalid-character error for a username with disallowed characters', async () => {
    const { result } = await renderHook(() => useRegisterLightningAddress(jest.fn()));

    await act(() => result.current.setLnAddress('invalid!name'));
    await act(async () => {
      await result.current.register();
    });

    expect(result.current.error).toBe(SetUsernameError.INVALID_CHARACTER);
    expect(mockRegister).not.toHaveBeenCalled();
  });

  it('surfaces the too-long error for an over-length username', async () => {
    const { result } = await renderHook(() => useRegisterLightningAddress(jest.fn()));

    await act(() => result.current.setLnAddress('a'.repeat(51)));
    await act(async () => {
      await result.current.register();
    });

    expect(result.current.error).toBe(SetUsernameError.TOO_LONG);
  });

  it('ignores a second register() call while the first is still in flight', async () => {
    let resolveCheck: (available: boolean) => void = () => {};
    mockCheckAvailable.mockReturnValue(
      new Promise<boolean>((resolve) => {
        resolveCheck = resolve;
      }),
    );
    const onRegistered = jest.fn();
    const { result } = await renderHook(() => useRegisterLightningAddress(onRegistered));

    await act(() => result.current.setLnAddress('alice'));

    let calls: Promise<void>[] = [];
    await act(() => {
      calls = [result.current.register(), result.current.register()];
    });

    await act(async () => {
      resolveCheck(true);
      await Promise.all(calls);
    });

    expect(mockCheckAvailable).toHaveBeenCalledTimes(1);
    expect(mockRegister).toHaveBeenCalledTimes(1);
    expect(onRegistered).toHaveBeenCalledTimes(1);
  });

  it('keeps loading true while the registration request is in flight', async () => {
    let resolveCheck: (available: boolean) => void = () => {};
    mockCheckAvailable.mockReturnValue(
      new Promise<boolean>((resolve) => {
        resolveCheck = resolve;
      }),
    );
    const { result } = await renderHook(() => useRegisterLightningAddress(jest.fn()));

    await act(() => result.current.setLnAddress('alice'));
    let pending: Promise<void> = Promise.resolve();
    await act(() => {
      pending = result.current.register();
    });

    expect(result.current.loading).toBe(true);

    await act(async () => {
      resolveCheck(true);
      await pending;
    });

    expect(result.current.loading).toBe(false);
  });
});
