import { UpdatePrompt } from '@app/components/app-update/app-update.logic';
import {
  APP_UPDATE_DECISION_WAIT_MS,
  AppUpdatePromptProvider,
  resetAppUpdateSession,
  useAppUpdate,
} from '@app/components/app-update/app-update-prompt-provider';
import { act, renderHook, waitFor } from '@testing-library/react-native';

type Status = {
  prompt: UpdatePrompt;
  isAnswered: boolean;
  minSupported: number;
  currentSupported: number;
  openStore: jest.Mock;
};
const mockOpenStore = jest.fn();
let mockStatus: Status;
jest.mock('@app/components/app-update/use-app-update-status', () => ({
  useAppUpdateStatus: () => mockStatus,
}));

/** Stored values by key, as AsyncStorage would keep them across sessions. */
let mockStore: Record<string, unknown> = {};
const mockSaveJson = jest.fn((key: string, value: unknown) => {
  mockStore[key] = value;
  return Promise.resolve();
});
jest.mock('@app/utils/storage', () => ({
  loadJson: (key: string) => Promise.resolve(mockStore[key] ?? null),
  saveJson: (key: string, value: unknown) => mockSaveJson(key, value),
}));

const status = (prompt: UpdatePrompt, isAnswered = true): Status => ({
  prompt,
  isAnswered,
  minSupported: 1250,
  currentSupported: 1300,
  openStore: mockOpenStore,
});

const renderProvider = () => renderHook(() => useAppUpdate(), { wrapper: AppUpdatePromptProvider });

beforeEach(() => {
  jest.clearAllMocks();
  mockStore = {};
  resetAppUpdateSession();
});

describe('AppUpdatePromptProvider', () => {
  it('reads as at rest outside a provider', async () => {
    const { result } = await renderHook(() => useAppUpdate());
    expect(result.current).toMatchObject({
      prompt: UpdatePrompt.None,
      isOwed: false,
      isHolding: false,
      isPending: false,
    });
  });

  it('holds the other prompts while the answer is pending, then lets go once it waited out', async () => {
    jest.useFakeTimers();
    try {
      mockStatus = status(UpdatePrompt.None, false);
      const { result } = await renderProvider();
      expect(result.current.isPending).toBe(true);
      expect(result.current.isHolding).toBe(true);

      await act(async () => {
        jest.advanceTimersByTime(APP_UPDATE_DECISION_WAIT_MS);
      });
      expect(result.current.isPending).toBe(false);
      expect(result.current.isHolding).toBe(false);
    } finally {
      jest.useRealTimers();
    }
  });

  it('owes the mandatory update until a dismissal, which it saves against the minimum build', async () => {
    mockStatus = status(UpdatePrompt.Mandatory);
    const { result } = await renderProvider();
    await waitFor(() => expect(result.current.isOwed).toBe(true));
    expect(result.current.isHolding).toBe(true);
    expect(result.current.remainingDismissals).toBe(2);

    await act(async () => result.current.dismiss());

    expect(result.current.isOwed).toBe(false);
    expect(result.current.isHolding).toBe(false);
    expect(mockSaveJson).toHaveBeenCalledWith('mandatoryUpdateGrace', {
      minSupported: 1250,
      dismissals: 1,
    });
  });

  it('keeps the mandatory update up and counts nothing when the user leaves for the store', async () => {
    mockStatus = status(UpdatePrompt.Mandatory);
    const { result } = await renderProvider();
    await waitFor(() => expect(result.current.isOwed).toBe(true));

    await act(async () => result.current.openUpdate());

    expect(mockOpenStore).toHaveBeenCalledTimes(1);
    expect(result.current.isOwed).toBe(true);
    expect(mockSaveJson).not.toHaveBeenCalled();
  });

  it('does not owe an optional update at app start once this release was answered', async () => {
    mockStatus = status(UpdatePrompt.Optional);
    const first = await renderProvider();
    await waitFor(() => expect(first.result.current.isOwed).toBe(true));
    await act(async () => first.result.current.openUpdate());
    await first.unmount();

    resetAppUpdateSession();
    const second = await renderProvider();
    await waitFor(() => expect(second.result.current.isPending).toBe(false));
    expect(second.result.current.isOwed).toBe(false);
    expect(second.result.current.isHolding).toBe(false);
  });

  it('logs instead of throwing when the dismissal cannot be saved', async () => {
    const log = jest.spyOn(console, 'log').mockImplementation(() => {});
    mockSaveJson.mockRejectedValueOnce(new Error('disk full'));
    mockStatus = status(UpdatePrompt.Optional);
    const { result } = await renderProvider();
    await waitFor(() => expect(result.current.isOwed).toBe(true));

    await act(async () => result.current.dismiss());

    expect(result.current.isOwed).toBe(false);
    expect(log).toHaveBeenCalledWith(
      expect.anything(),
      'error saving the optional update dismissal',
    );
    log.mockRestore();
  });
});
