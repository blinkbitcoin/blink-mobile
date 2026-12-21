import {
  markSelfCustodialInfoBulletinDismissedFor,
  useSelfCustodialInfoBulletinState,
} from '@app/hooks/use-self-custodial-info-bulletin-state';
import { act, renderHook } from '@testing-library/react-native';

const mockActiveWallet = jest.fn();
const mockAccountRegistry = jest.fn();
const mockGetItem = jest.fn();
const mockSetItem = jest.fn();
const mockReportError = jest.fn();

jest.mock('@app/hooks/use-active-wallet', () => ({
  useActiveWallet: () => mockActiveWallet(),
}));

jest.mock('@app/hooks/use-account-registry', () => ({
  useAccountRegistry: () => mockAccountRegistry(),
}));

jest.mock('@app/utils/error-logging', () => ({
  reportError: (...args: unknown[]) => mockReportError(...args),
}));

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: (...args: string[]) => mockGetItem(...args),
  setItem: (...args: string[]) => mockSetItem(...args),
}));

jest.mock('@app/utils/error-logging', () => ({
  reportError: (...args: unknown[]) => mockReportError(...args),
}));

const selfCustodialAccount = { type: 'self-custodial', id: 'test-self-custodial-uuid' };
const custodialAccount = { type: 'custodial', id: 'test-custodial-uuid' };

describe('useSelfCustodialInfoBulletinState', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockActiveWallet.mockReturnValue({ isReady: true });
    mockAccountRegistry.mockReturnValue({ activeAccount: selfCustodialAccount });
    mockGetItem.mockResolvedValue(null);
    mockSetItem.mockResolvedValue(undefined);
  });

  it('hides while the dismissal flag is still loading', async () => {
    mockGetItem.mockReturnValue(new Promise(() => {}));

    const { result } = await renderHook(() => useSelfCustodialInfoBulletinState());

    expect(result.current.shouldShow).toBe(false);
  });

  it('shows for a self-custodial account that has not dismissed it', async () => {
    const { result } = await renderHook(() => useSelfCustodialInfoBulletinState());

    await act(async () => {});

    expect(result.current.shouldShow).toBe(true);
  });

  it('hides for custodial accounts', async () => {
    mockAccountRegistry.mockReturnValue({ activeAccount: custodialAccount });

    const { result } = await renderHook(() => useSelfCustodialInfoBulletinState());

    await act(async () => {});

    expect(result.current.shouldShow).toBe(false);
  });

  it('hides while the active wallet is not ready (account switch in flight)', async () => {
    mockActiveWallet.mockReturnValue({ isReady: false });

    const { result } = await renderHook(() => useSelfCustodialInfoBulletinState());

    await act(async () => {});

    expect(result.current.shouldShow).toBe(false);
  });

  it('stays hidden when it was dismissed in a previous session', async () => {
    mockGetItem.mockResolvedValue('true');

    const { result } = await renderHook(() => useSelfCustodialInfoBulletinState());

    await act(async () => {});

    expect(result.current.shouldShow).toBe(false);
  });

  it('dismisses permanently and persists the flag per account', async () => {
    const { result } = await renderHook(() => useSelfCustodialInfoBulletinState());

    await act(async () => {});

    await act(() => {
      result.current.dismiss();
    });

    expect(result.current.shouldShow).toBe(false);
    expect(mockSetItem).toHaveBeenCalledWith(
      'selfCustodialInfoBulletinDismissed:test-self-custodial-uuid',
      'true',
    );
  });

  it('does not persist a dismissal when there is no self-custodial account', async () => {
    mockAccountRegistry.mockReturnValue({ activeAccount: custodialAccount });

    const { result } = await renderHook(() => useSelfCustodialInfoBulletinState());

    await act(async () => {});

    await act(() => {
      result.current.dismiss();
    });

    expect(mockSetItem).not.toHaveBeenCalled();
  });

  it('reports a failed dismissal write but stays dismissed for the session', async () => {
    const writeError = new Error('disk full');
    mockSetItem.mockRejectedValue(writeError);

    const { result } = await renderHook(() => useSelfCustodialInfoBulletinState());

    await act(async () => {});
    await act(async () => {
      result.current.dismiss();
    });

    expect(result.current.shouldShow).toBe(false);
    expect(mockReportError).toHaveBeenCalledWith(
      'Self-custodial info bulletin dismiss write',
      writeError,
    );
  });

  it('hides when there is no active account at all', async () => {
    mockAccountRegistry.mockReturnValue({ activeAccount: undefined });

    const { result } = await renderHook(() => useSelfCustodialInfoBulletinState());

    await act(async () => {});

    expect(result.current.shouldShow).toBe(false);
    expect(mockGetItem).not.toHaveBeenCalled();
  });

  it('ignores a stale dismissal read from the previous account after a switch', async () => {
    const otherSelfCustodialAccount = {
      type: 'self-custodial',
      id: 'other-self-custodial-uuid',
    };
    let resolveFirstRead!: (value: string | null) => void;
    mockGetItem.mockImplementation((key: string) =>
      key === 'selfCustodialInfoBulletinDismissed:test-self-custodial-uuid'
        ? new Promise((resolve) => {
            resolveFirstRead = resolve;
          })
        : Promise.resolve(null),
    );

    const { result, rerender } = await renderHook(() => useSelfCustodialInfoBulletinState());
    await act(async () => {});
    expect(result.current.shouldShow).toBe(false);

    mockAccountRegistry.mockReturnValue({ activeAccount: otherSelfCustodialAccount });
    await rerender({});
    await act(async () => {});
    expect(result.current.shouldShow).toBe(true);

    // The first account's read lands late; without the isMounted guard it would
    // overwrite the second account's dismissal and hide the bulletin.
    await act(async () => {
      resolveFirstRead('true');
    });

    expect(mockGetItem).toHaveBeenCalledWith(
      'selfCustodialInfoBulletinDismissed:other-self-custodial-uuid',
    );
    expect(result.current.shouldShow).toBe(true);
  });

  it('hides again when switching from a self-custodial to a custodial account', async () => {
    const { result, rerender } = await renderHook(() => useSelfCustodialInfoBulletinState());
    await act(async () => {});
    expect(result.current.shouldShow).toBe(true);

    mockAccountRegistry.mockReturnValue({ activeAccount: custodialAccount });
    await rerender({});
    await act(async () => {});

    expect(result.current.shouldShow).toBe(false);
  });

  /** What a restore writes before the account becomes active: the same flag a dismissal
   *  sets, so the restored account lands on a home screen without the bulletin. */
  describe('markSelfCustodialInfoBulletinDismissedFor', () => {
    it('hides the bulletin for the account it was written for', async () => {
      const stored: Record<string, string> = {};
      mockSetItem.mockImplementation(async (key: string, value: string) => {
        stored[key] = value;
      });
      mockGetItem.mockImplementation(async (key: string) => stored[key] ?? null);

      await markSelfCustodialInfoBulletinDismissedFor('test-self-custodial-uuid');
      const { result } = await renderHook(() => useSelfCustodialInfoBulletinState());
      await act(async () => {});

      expect(result.current.shouldShow).toBe(false);
    });

    it('leaves other self-custodial accounts eligible', async () => {
      const stored: Record<string, string> = {};
      mockSetItem.mockImplementation(async (key: string, value: string) => {
        stored[key] = value;
      });
      mockGetItem.mockImplementation(async (key: string) => stored[key] ?? null);

      await markSelfCustodialInfoBulletinDismissedFor('restored-uuid');
      const { result } = await renderHook(() => useSelfCustodialInfoBulletinState());
      await act(async () => {});

      expect(result.current.shouldShow).toBe(true);
    });

    it('reports a failed write instead of throwing', async () => {
      const failure = new Error('disk full');
      mockSetItem.mockRejectedValue(failure);

      await expect(
        markSelfCustodialInfoBulletinDismissedFor('test-self-custodial-uuid'),
      ).resolves.toBeUndefined();
      expect(mockReportError).toHaveBeenCalledWith(
        'Self-custodial info bulletin dismiss write',
        failure,
      );
    });
  });
});
