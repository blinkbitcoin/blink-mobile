import {
  resetNoteToSelfNoticeSessionForTests,
  useTransactionNoteToSelf,
} from '@app/hooks/use-transaction-note-to-self';
import { NoteToSelfNotice } from '@app/types/transaction-note-to-self';
import { AccountType } from '@app/types/wallet';
import { it } from '@jest/globals';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { AppState, type AppStateStatus, Keyboard } from 'react-native';

let mockActiveAccount: { id: string; type: AccountType } | undefined;
jest.mock('@app/hooks/use-account-registry', () => ({
  useAccountRegistry: () => ({ activeAccount: mockActiveAccount }),
}));

const mockLoad = jest.fn();
const mockSave = jest.fn();
const mockCached = jest.fn();
jest.mock('@app/self-custodial/adapters/transaction-note-to-self', () => ({
  createSelfCustodialTransactionNoteToSelfStore: () => ({
    load: (...args: unknown[]) => mockLoad(...args),
    save: (...args: unknown[]) => mockSave(...args),
    cached: (...args: unknown[]) => mockCached(...args),
  }),
}));

/** Each account's recorded popup state on this install. */
let mockNoticeStates = new Map<string, string>();
/** Set to keep the popup state loading. */
let mockNoticeRead: Promise<string> | undefined;
const mockMarkNotice = jest.fn();
jest.mock('@app/self-custodial/storage/transaction-note-to-self-notice', () => ({
  ...jest.requireActual('@app/self-custodial/storage/transaction-note-to-self-notice'),
  readTransactionNoteToSelfNotice: (accountId: string) =>
    mockNoticeRead ?? Promise.resolve(mockNoticeStates.get(accountId) ?? 'unseen'),
  markTransactionNoteToSelfNotice: (...args: unknown[]) => mockMarkNotice(...args),
}));

let mockIsCloudBackedUp = false;
jest.mock('@app/self-custodial/providers/backup-state', () => ({
  useBackupState: () => ({ backupState: null }),
  isCloudSeedBackupCompleted: () => mockIsCloudBackedUp,
}));

let changeApp: (state: AppStateStatus) => void = () => {};
const removeListener = jest.fn();

describe('useTransactionNoteToSelf', () => {
  beforeEach(async () => {
    removeListener.mockClear();
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_, handler) => {
      changeApp = handler as (state: AppStateStatus) => void;
      return { remove: removeListener } as ReturnType<typeof AppState.addEventListener>;
    });
    mockNoticeStates = new Map();
    mockNoticeRead = undefined;
    mockMarkNotice.mockReset().mockImplementation(async (accountId: string, state: string) => {
      mockNoticeStates.set(accountId, state);
      return true;
    });
    mockIsCloudBackedUp = false;
    resetNoteToSelfNoticeSessionForTests();
    mockActiveAccount = { id: 'account-1', type: AccountType.SelfCustodial };
    mockLoad.mockReset().mockResolvedValue('');
    mockSave.mockReset().mockResolvedValue(true);
    mockCached.mockReset().mockReturnValue(undefined);
  });

  it('shows a note to self already in memory on the first frame, without reading', async () => {
    mockCached.mockReturnValue('Rent');
    const frames: string[] = [];
    const { result } = await renderHook(() => {
      const state = useTransactionNoteToSelf('tx-1');
      frames.push(state.noteToSelf);
      return state;
    });

    expect(frames[0]).toBe('Rent');
    await act(async () => {});
    expect(mockLoad).not.toHaveBeenCalled();

    await act(() => result.current.setNoteToSelf('Rent March'));
    await act(() => result.current.save());
    expect(mockSave).toHaveBeenCalledWith('tx-1', 'Rent March');
  });

  it('shows the note to self stored for the payment', async () => {
    mockLoad.mockResolvedValue('Rent');
    const { result } = await renderHook(() => useTransactionNoteToSelf('tx-1'));

    await waitFor(() => expect(result.current.noteToSelf).toBe('Rent'));
    expect(mockLoad).toHaveBeenCalledWith('tx-1');
  });

  it('saves the cleaned note to self, and shows it cleaned', async () => {
    const { result } = await renderHook(() => useTransactionNoteToSelf('tx-1'));
    await waitFor(() => expect(mockLoad).toHaveBeenCalled());
    await act(async () => {});

    await act(() => result.current.setNoteToSelf('  Rent\nMarch '));
    await act(() => result.current.save());

    expect(mockSave).toHaveBeenCalledWith('tx-1', 'Rent March');
    expect(result.current.noteToSelf).toBe('Rent March');
  });

  it('skips a save when nothing changed', async () => {
    mockLoad.mockResolvedValue('Rent');
    const { result } = await renderHook(() => useTransactionNoteToSelf('tx-1'));
    await waitFor(() => expect(result.current.noteToSelf).toBe('Rent'));

    await act(() => result.current.save());

    expect(mockSave).not.toHaveBeenCalled();
  });

  it("saves nothing while the store can't be read", async () => {
    mockLoad.mockResolvedValue(undefined);
    const { result } = await renderHook(() => useTransactionNoteToSelf('tx-1'));
    await act(async () => {});

    await act(() => result.current.setNoteToSelf('Rent'));
    await act(() => result.current.save());

    expect(mockSave).not.toHaveBeenCalled();
  });

  it('keeps what was typed when the screen closes without a blur', async () => {
    const { result, unmount } = await renderHook(() => useTransactionNoteToSelf('tx-1'));
    await act(async () => {});

    await act(() => result.current.setNoteToSelf('Rent'));
    await unmount();

    expect(mockSave).toHaveBeenCalledWith('tx-1', 'Rent');
  });

  it('keeps what was typed while the store was loading, over the stored one', async () => {
    let finishLoad: (noteToSelf: string) => void = () => {};
    mockLoad.mockReturnValue(
      new Promise<string>((resolve) => {
        finishLoad = resolve;
      }),
    );
    const { result } = await renderHook(() => useTransactionNoteToSelf('tx-1'));

    await act(() => result.current.setNoteToSelf('Coffee'));
    await act(async () => finishLoad('Rent'));

    expect(result.current.noteToSelf).toBe('Coffee');
    await act(() => result.current.save());
    expect(mockSave).toHaveBeenCalledWith('tx-1', 'Coffee');
  });

  it("tries a save again after one that wasn't stored", async () => {
    mockSave.mockResolvedValueOnce(false);
    const { result } = await renderHook(() => useTransactionNoteToSelf('tx-1'));
    await act(async () => {});

    await act(() => result.current.setNoteToSelf('Rent'));
    await act(async () => result.current.save());
    await act(() => result.current.save());

    expect(mockSave).toHaveBeenCalledTimes(2);
    expect(mockSave).toHaveBeenLastCalledWith('tx-1', 'Rent');
  });

  describe('leaving the app', () => {
    it.each<AppStateStatus>(['background', 'inactive'])(
      'keeps what was typed when the app goes %s, leaving the field as typed',
      async (state) => {
        const { result } = await renderHook(() => useTransactionNoteToSelf('tx-1'));
        await act(async () => {});

        await act(() => result.current.setNoteToSelf('Rent '));
        await act(() => changeApp(state));

        expect(mockSave).toHaveBeenCalledWith('tx-1', 'Rent');
        expect(result.current.noteToSelf).toBe('Rent ');
      },
    );

    it('saves nothing when the app comes back', async () => {
      const { result } = await renderHook(() => useTransactionNoteToSelf('tx-1'));
      await act(async () => {});

      await act(() => result.current.setNoteToSelf('Rent'));
      await act(() => changeApp('active'));

      expect(mockSave).not.toHaveBeenCalled();
    });

    it('stops listening when the screen closes', async () => {
      const { unmount } = await renderHook(() => useTransactionNoteToSelf('tx-1'));
      await act(async () => {});

      await unmount();

      expect(removeListener).toHaveBeenCalledTimes(1);
    });
  });

  it('keeps a custodial note to self only on screen', async () => {
    mockActiveAccount = { id: 'account-1', type: AccountType.Custodial };
    const { result } = await renderHook(() => useTransactionNoteToSelf('tx-1'));

    await act(() => result.current.setNoteToSelf('Rent'));
    await act(() => result.current.save());

    expect(result.current.noteToSelf).toBe('Rent');
    expect(mockLoad).not.toHaveBeenCalled();
    expect(mockSave).not.toHaveBeenCalled();
  });

  describe('the popup', () => {
    const dismissKeyboard = jest.spyOn(Keyboard, 'dismiss');
    beforeEach(async () => dismissKeyboard.mockClear());

    const focusOnce = async (txId = 'tx-1') => {
      const hook = await renderHook(() => useTransactionNoteToSelf(txId));
      await act(async () => {});
      await act(() => hook.result.current.onFocus());
      return hook;
    };

    describe('without a cloud backup', () => {
      it('opens "on this phone" at the first focus, keyboard closed, recording nothing', async () => {
        const { result } = await focusOnce();

        expect(result.current.notice).toBe(NoteToSelfNotice.OnThisPhone);
        expect(dismissKeyboard).toHaveBeenCalledTimes(1);
        expect(mockMarkNotice).not.toHaveBeenCalled();
      });

      it('opens once per app session, and again in the next one after Close', async () => {
        const first = await focusOnce();
        await act(() => first.result.current.dismissNotice());
        expect(first.result.current.notice).toBeNull();
        await act(() => first.result.current.onFocus());
        expect(first.result.current.notice).toBeNull();
        await first.unmount();

        const sameSession = await focusOnce('tx-2');
        expect(sameSession.result.current.notice).toBeNull();
        await sameSession.unmount();

        resetNoteToSelfNoticeSessionForTests();
        const nextSession = await focusOnce();
        expect(nextSession.result.current.notice).toBe(NoteToSelfNotice.OnThisPhone);
      });

      it('records "Turn on backup", and opens again next session if the backup never completed', async () => {
        const first = await focusOnce();
        await act(() => first.result.current.turnOnBackup());
        expect(mockMarkNotice).toHaveBeenCalledWith('account-1', 'turn-on-backup');
        await first.unmount();

        resetNoteToSelfNoticeSessionForTests();
        const { result } = await focusOnce();
        expect(result.current.notice).toBe(NoteToSelfNotice.OnThisPhone);
      });

      it('opens on each account on its own', async () => {
        await (await focusOnce()).unmount();

        mockActiveAccount = { id: 'account-2', type: AccountType.SelfCustodial };
        const { result } = await focusOnce('tx-2');

        expect(result.current.notice).toBe(NoteToSelfNotice.OnThisPhone);
      });
    });

    describe('with a cloud backup', () => {
      beforeEach(() => {
        mockIsCloudBackedUp = true;
      });

      it('opens "backed up" once, recorded as it shows', async () => {
        const first = await focusOnce();
        expect(first.result.current.notice).toBe(NoteToSelfNotice.BackedUp);
        expect(mockMarkNotice).toHaveBeenCalledWith('account-1', 'seen');
        expect(dismissKeyboard).toHaveBeenCalledTimes(1);
        await act(() => first.result.current.dismissNotice());
        await first.unmount();

        resetNoteToSelfNoticeSessionForTests();
        const { result } = await focusOnce();
        expect(result.current.notice).toBeNull();
      });

      it('never opens once "Turn on backup" led to the backup', async () => {
        mockNoticeStates.set('account-1', 'turn-on-backup');

        const { result } = await focusOnce();

        expect(result.current.notice).toBeNull();
        expect(mockMarkNotice).not.toHaveBeenCalled();
      });

      it('opens "backed up" after a cloud restore even if "on this phone" showed this session', async () => {
        mockIsCloudBackedUp = false;
        await (await focusOnce()).unmount();
        mockIsCloudBackedUp = true;

        const { result } = await focusOnce();

        expect(result.current.notice).toBe(NoteToSelfNotice.BackedUp);
      });
    });

    it("waits for the account's popup state before deciding", async () => {
      mockNoticeRead = new Promise(() => {});
      const { result } = await renderHook(() => useTransactionNoteToSelf('tx-1'));

      await act(() => result.current.onFocus());

      expect(result.current.notice).toBeNull();
    });

    it('never opens on a custodial account', async () => {
      mockActiveAccount = { id: 'account-1', type: AccountType.Custodial };

      const { result } = await focusOnce();

      expect(result.current.notice).toBeNull();
    });
  });
});
