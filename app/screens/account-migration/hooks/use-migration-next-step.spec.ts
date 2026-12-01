import { useMigrationNextStep } from '@app/screens/account-migration/hooks/use-migration-next-step';
import { act, renderHook } from '@testing-library/react-native';

const mockNavigate = jest.fn();
const mockReplace = jest.fn();
const mockNavigateToCheckpoint = jest.fn();
const mockReplaceToCheckpoint = jest.fn();
let mockIsAtCommitPoint = false;
let mockCheckpointLoading = false;
let mockHasTransactions = false;
let mockTransactionsLoading = false;

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate, replace: mockReplace }),
}));

jest.mock('@app/screens/account-migration/hooks/use-migration-checkpoint', () => ({
  useMigrationCheckpoint: () => ({
    navigateToCheckpoint: mockNavigateToCheckpoint,
    replaceToCheckpoint: mockReplaceToCheckpoint,
    isAtCommitPoint: mockIsAtCommitPoint,
    loading: mockCheckpointLoading,
  }),
}));

jest.mock('@app/screens/account-migration/hooks/use-has-transactions', () => ({
  useHasTransactions: () => ({
    hasTransactions: mockHasTransactions,
    loading: mockTransactionsLoading,
  }),
}));

describe('useMigrationNextStep', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockIsAtCommitPoint = false;
    mockCheckpointLoading = false;
    mockHasTransactions = false;
    mockTransactionsLoading = false;
  });

  it('offers the history download to a fresh migration with history', async () => {
    mockHasTransactions = true;

    const { result } = await renderHook(() => useMigrationNextStep());
    await act(() => {
      result.current.goToNextStep();
    });

    expect(mockNavigate).toHaveBeenCalledWith('accountMigrationDownloadHistory');
    expect(mockNavigateToCheckpoint).not.toHaveBeenCalled();
  });

  it('skips the download for a fresh migration without history', async () => {
    const { result } = await renderHook(() => useMigrationNextStep());
    await act(() => {
      result.current.goToNextStep();
    });

    expect(mockNavigateToCheckpoint).toHaveBeenCalledTimes(1);
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('returns to the checkpoint when resuming at the commit point even with history', async () => {
    mockHasTransactions = true;
    mockIsAtCommitPoint = true;

    const { result } = await renderHook(() => useMigrationNextStep());
    await act(() => {
      result.current.goToNextStep();
    });

    expect(mockNavigateToCheckpoint).toHaveBeenCalledTimes(1);
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  /** A flow left before the commit point replays every step, so the download it already
   *  skipped once is offered again rather than jumped over (#4109). */
  it('offers the history download again to a restarted pre-commit migration', async () => {
    mockHasTransactions = true;
    mockIsAtCommitPoint = false;

    const { result } = await renderHook(() => useMigrationNextStep());
    await act(() => {
      result.current.goToNextStep();
    });

    expect(mockNavigate).toHaveBeenCalledWith('accountMigrationDownloadHistory');
    expect(mockNavigateToCheckpoint).not.toHaveBeenCalled();
  });

  /** A screen that skips itself must land where advancing through it would have, or the
   *  history export is silently lost on that path (#4109). */
  it('replaces onto the history download for a skip guard with history', async () => {
    mockHasTransactions = true;

    const { result } = await renderHook(() => useMigrationNextStep());
    await act(() => {
      result.current.replaceToNextStep();
    });

    expect(mockReplace).toHaveBeenCalledWith('accountMigrationDownloadHistory');
    expect(mockReplaceToCheckpoint).not.toHaveBeenCalled();
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('replaces onto the checkpoint for a skip guard without history', async () => {
    const { result } = await renderHook(() => useMigrationNextStep());
    await act(() => {
      result.current.replaceToNextStep();
    });

    expect(mockReplaceToCheckpoint).toHaveBeenCalledTimes(1);
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('replaces onto the checkpoint for a skip guard at the commit point', async () => {
    mockHasTransactions = true;
    mockIsAtCommitPoint = true;

    const { result } = await renderHook(() => useMigrationNextStep());
    await act(() => {
      result.current.replaceToNextStep();
    });

    expect(mockReplaceToCheckpoint).toHaveBeenCalledTimes(1);
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('reports loading while the transaction check loads', async () => {
    mockTransactionsLoading = true;

    const { result } = await renderHook(() => useMigrationNextStep());

    expect(result.current.loading).toBe(true);
  });

  it('reports loading while the checkpoint loads', async () => {
    mockCheckpointLoading = true;

    const { result } = await renderHook(() => useMigrationNextStep());

    expect(result.current.loading).toBe(true);
  });
});
