import { UpdatePrompt } from '@app/components/app-update/app-update.logic';
import {
  APP_UPDATE_DECISION_WAIT_MS,
  AppUpdatePromptProvider,
  resetAppUpdateSession,
  useAppUpdate,
} from '@app/components/app-update/app-update-prompt-provider';
import { useAppUpdatePrompt } from '@app/components/app-update/use-app-update-prompt';
import { APP_STORE_LINK } from '@app/config/appinfo';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { Linking } from 'react-native';

const mockUseMobileUpdateQuery = jest.fn();
jest.mock('@app/graphql/generated', () => ({
  ...jest.requireActual('@app/graphql/generated'),
  useMobileUpdateQuery: (options: unknown) => mockUseMobileUpdateQuery(options),
}));

/** Stored values by key, as AsyncStorage would keep them across sessions. */
let mockStore: Record<string, unknown> = {};
const mockSaveJson = jest.fn((key: string, value: unknown) => {
  mockStore[key] = value;
  return Promise.resolve();
});
const mockLoadJson = jest.fn((key: string) => Promise.resolve(mockStore[key] ?? null));
jest.mock('@app/utils/storage', () => ({
  loadJson: (key: string) => mockLoadJson(key),
  saveJson: (key: string, value: unknown) => mockSaveJson(key, value),
}));

/** The device-info mock reports build 1234. */
const versions = ({ currentSupported, minSupported }: Record<string, number>) => ({
  data: {
    mobileVersions: [
      { platform: 'ios', currentSupported, minSupported },
      { platform: 'android', currentSupported, minSupported },
    ],
  },
});
const OPTIONAL = versions({ currentSupported: 1300, minSupported: 1000 });
const OPTIONAL_NEXT_RELEASE = versions({ currentSupported: 1400, minSupported: 1000 });
const MANDATORY = versions({ currentSupported: 1300, minSupported: 1250 });

const nowInSeconds = () => Math.floor(Date.now() / 1000);
/** A payment the session saw land, made just now. */
const payment = (id: string, createdAt = nowInSeconds()) => ({ id, createdAt });

type Props = Parameters<typeof useAppUpdatePrompt>[0];
const baseProps: Props = {
  isBlocked: false,
  isFocused: true,
  accountId: 'account-1',
  latestTransaction: payment('tx-1'),
};

/** The home's side of the prompt, and the provider's Update required screen beside it. */
const useHomeSide = (p: Props) => ({
  ...useAppUpdatePrompt(p),
  isUpdateRequired: useAppUpdate().isUpdateRequired,
});

const render = (props: Partial<Props> = {}) =>
  renderHook((p: Props) => useHomeSide(p), {
    initialProps: { ...baseProps, ...props },
    wrapper: AppUpdatePromptProvider,
  });

/** A cold launch: the session is fresh, the device storage is not. */
const relaunch = () => resetAppUpdateSession();

beforeEach(() => {
  mockStore = {};
  mockSaveJson.mockClear();
  relaunch();
  jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
});

describe('useAppUpdatePrompt, optional update', () => {
  beforeEach(() => mockUseMobileUpdateQuery.mockReturnValue(OPTIONAL));

  it('asks for the versions on every account, self-custodial included', async () => {
    await render();
    expect(mockUseMobileUpdateQuery).toHaveBeenLastCalledWith({ fetchPolicy: 'no-cache' });
  });

  it('shows at the first app start, never as the Update required screen', async () => {
    const { result } = await render();
    await waitFor(() => expect(result.current.isVisible).toBe(true));
    expect(result.current.prompt).toBe(UpdatePrompt.Optional);
    expect(result.current.isUpdateRequired).toBe(false);
  });

  it('waits while blocked or while the home is not in front', async () => {
    const { result, rerender } = await render({ isBlocked: true });
    await act(async () => {});
    expect(result.current.isVisible).toBe(false);
    await rerender({ ...baseProps, isFocused: false });
    expect(result.current.isVisible).toBe(false);
    await rerender(baseProps);
    expect(result.current.isVisible).toBe(true);
  });

  it('stops showing at app start once dismissed, and comes back after a payment', async () => {
    const first = await render();
    await waitFor(() => expect(first.result.current.isVisible).toBe(true));
    await act(async () => {
      first.result.current.dismiss();
    });
    expect(first.result.current.isVisible).toBe(false);
    expect(mockStore.optionalUpdateDismissal).toEqual({ currentSupported: 1300 });
    await first.unmount();

    relaunch();
    const second = await render();
    await act(async () => {});
    expect(second.result.current.isVisible).toBe(false);

    await second.rerender({ ...baseProps, latestTransaction: payment('tx-2') });
    expect(second.result.current.isVisible).toBe(true);
  });

  it('is not owed by a payment from before the session, listed once a sync lands', async () => {
    mockStore.optionalUpdateDismissal = { currentSupported: 1300 };
    const { result, rerender } = await render();
    await act(async () => {});
    const anHourBeforeLaunch = nowInSeconds() - 60 * 60;
    await rerender({ ...baseProps, latestTransaction: payment('tx-0', anHourBeforeLaunch) });
    expect(result.current.isVisible).toBe(false);
  });

  it("takes a payment a few seconds off the phone's clock as this session's", async () => {
    mockStore.optionalUpdateDismissal = { currentSupported: 1300 };
    const { result, rerender } = await render();
    await act(async () => {});
    await rerender({ ...baseProps, latestTransaction: payment('tx-2', nowInSeconds() - 30) });
    expect(result.current.isVisible).toBe(true);
  });

  it('waits out a trip away from the home without answering it', async () => {
    const { result, rerender } = await render();
    await waitFor(() => expect(result.current.isVisible).toBe(true));
    await rerender({ ...baseProps, isFocused: false });
    expect(result.current.isVisible).toBe(false);
    await rerender(baseProps);
    expect(result.current.isVisible).toBe(true);
    expect(mockSaveJson).not.toHaveBeenCalled();
  });

  it('shows again at app start for a newer release', async () => {
    mockStore.optionalUpdateDismissal = { currentSupported: 1300 };
    mockUseMobileUpdateQuery.mockReturnValue(OPTIONAL_NEXT_RELEASE);
    const { result } = await render();
    await waitFor(() => expect(result.current.isVisible).toBe(true));
  });

  it('is not owed again by a switch of account', async () => {
    mockStore.optionalUpdateDismissal = { currentSupported: 1300 };
    const { result, rerender } = await render();
    await act(async () => {});
    await rerender({ ...baseProps, accountId: 'account-2', latestTransaction: payment('tx-9') });
    expect(result.current.isVisible).toBe(false);
  });

  it('is answered for this release when the user leaves for the store', async () => {
    const { result } = await render();
    await waitFor(() => expect(result.current.isVisible).toBe(true));
    await act(async () => {
      result.current.openUpdate();
    });
    expect(Linking.openURL).toHaveBeenCalledWith(APP_STORE_LINK);
    expect(result.current.isVisible).toBe(false);
    expect(mockStore.optionalUpdateDismissal).toEqual({ currentSupported: 1300 });
  });
});

describe('useAppUpdatePrompt, mandatory update', () => {
  beforeEach(() => mockUseMobileUpdateQuery.mockReturnValue(MANDATORY));

  it('waits for the stored dismissals before showing', async () => {
    let resolve: (value: null) => void = () => {};
    mockLoadJson.mockReturnValueOnce(
      new Promise<null>((r) => {
        resolve = r;
      }),
    );
    const { result } = await render();
    expect(result.current.isVisible).toBe(false);
    await act(async () => resolve(null));
    expect(result.current.isVisible).toBe(true);
  });

  it('shows at every app start, dismissible twice, then gives way to the Update required screen', async () => {
    const first = await render();
    await waitFor(() => expect(first.result.current.isVisible).toBe(true));
    expect(first.result.current.remainingDismissals).toBe(2);
    await act(async () => {
      first.result.current.dismiss();
    });
    expect(first.result.current.isVisible).toBe(false);
    await first.rerender({ ...baseProps, latestTransaction: payment('tx-2') });
    expect(first.result.current.isVisible).toBe(false);
    await first.unmount();

    relaunch();
    const second = await render();
    await waitFor(() => expect(second.result.current.isVisible).toBe(true));
    expect(second.result.current.remainingDismissals).toBe(1);
    await act(async () => {
      second.result.current.dismiss();
    });
    expect(second.result.current.isVisible).toBe(false);
    expect(second.result.current.isUpdateRequired).toBe(false);
    await second.rerender({ ...baseProps, latestTransaction: payment('tx-3') });
    expect(second.result.current.isVisible).toBe(false);
    await second.unmount();

    relaunch();
    const third = await render();
    await waitFor(() => expect(third.result.current.isUpdateRequired).toBe(true));
    expect(third.result.current.isVisible).toBe(false);
    expect(third.result.current.remainingDismissals).toBe(0);
    mockSaveJson.mockClear();
    await act(async () => {
      third.result.current.dismiss();
    });
    expect(third.result.current.isUpdateRequired).toBe(true);
    expect(mockSaveJson).not.toHaveBeenCalled();
  });

  it('stays down for the session when the home remounts after the last dismissal', async () => {
    mockStore.mandatoryUpdateGrace = { minSupported: 1250, dismissals: 1 };
    const first = await render();
    await waitFor(() => expect(first.result.current.isVisible).toBe(true));
    await act(async () => {
      first.result.current.dismiss();
    });
    await first.unmount();

    const remounted = await render();
    await act(async () => {});
    expect(remounted.result.current.isVisible).toBe(false);
  });

  it('counts a double tap on Later once', async () => {
    const { result } = await render();
    await waitFor(() => expect(result.current.isVisible).toBe(true));
    await act(async () => {
      result.current.dismiss();
    });
    /** The backdrop, tapped again while the modal fades out. */
    await act(async () => {
      result.current.dismiss();
    });
    expect(mockStore.mandatoryUpdateGrace).toEqual({ minSupported: 1250, dismissals: 1 });
  });

  it("is back after a reinstall, which wipes the dismissals with the app's storage", async () => {
    mockStore.mandatoryUpdateGrace = { minSupported: 1250, dismissals: 2 };
    mockStore = {};
    const { result } = await render();
    await waitFor(() => expect(result.current.isVisible).toBe(true));
    expect(result.current.remainingDismissals).toBe(2);
  });

  it('gives a later minimum supported build a fresh grace', async () => {
    mockStore.mandatoryUpdateGrace = { minSupported: 1200, dismissals: 2 };
    const { result } = await render();
    await waitFor(() => expect(result.current.isVisible).toBe(true));
    expect(result.current.isUpdateRequired).toBe(false);
    expect(result.current.remainingDismissals).toBe(2);
  });

  it('stays up after the user leaves for the store', async () => {
    const { result } = await render();
    await waitFor(() => expect(result.current.isVisible).toBe(true));
    await act(async () => {
      result.current.openUpdate();
    });
    expect(result.current.isVisible).toBe(true);
  });
});

/** The update goes before every other prompt and the two-factor blocking screen: they
 *  read this hold and wait. */
describe('useAppUpdatePrompt, holding the other prompts', () => {
  it('holds them while the version answer is pending', async () => {
    mockUseMobileUpdateQuery.mockReturnValue({ data: undefined, loading: true });
    const { result } = await render();
    expect(result.current.isHolding).toBe(true);
    expect(result.current.isVisible).toBe(false);
  });

  it('lets them go once a stalled answer has been waited out', async () => {
    jest.useFakeTimers();
    try {
      mockUseMobileUpdateQuery.mockReturnValue({ data: undefined, loading: true });
      const { result } = await render();
      await act(async () => {
        jest.advanceTimersByTime(APP_UPDATE_DECISION_WAIT_MS);
      });
      expect(result.current.isHolding).toBe(false);
    } finally {
      jest.useRealTimers();
    }
  });

  it('lets them go when the version answer fails', async () => {
    mockUseMobileUpdateQuery.mockReturnValue({
      data: undefined,
      loading: false,
      error: new Error('offline'),
    });
    const { result } = await render();
    expect(result.current.isHolding).toBe(false);
  });

  it('does not hold them on an up-to-date build', async () => {
    mockUseMobileUpdateQuery.mockReturnValue(
      versions({ currentSupported: 1234, minSupported: 1000 }),
    );
    const { result } = await render();
    await act(async () => {});
    expect(result.current.isHolding).toBe(false);
  });

  it('holds them while the dismissals are read, and while the mandatory one is up', async () => {
    mockUseMobileUpdateQuery.mockReturnValue(MANDATORY);
    const { result } = await render();
    expect(result.current.isHolding).toBe(true);
    await waitFor(() => expect(result.current.isVisible).toBe(true));
    expect(result.current.isHolding).toBe(true);
  });

  it('lets them go for the session once the mandatory one is dismissed', async () => {
    mockUseMobileUpdateQuery.mockReturnValue(MANDATORY);
    const { result } = await render();
    await waitFor(() => expect(result.current.isVisible).toBe(true));
    await act(async () => {
      result.current.dismiss();
    });
    expect(result.current.isHolding).toBe(false);
  });

  it('holds them for good behind the Update required screen', async () => {
    mockStore.mandatoryUpdateGrace = { minSupported: 1250, dismissals: 2 };
    mockUseMobileUpdateQuery.mockReturnValue(MANDATORY);
    const { result } = await render();
    await waitFor(() => expect(result.current.isUpdateRequired).toBe(true));
    await act(async () => {
      result.current.dismiss();
    });
    expect(result.current.isHolding).toBe(true);
    expect(result.current.isVisible).toBe(false);
  });

  it('holds them while it is up for the leave to the store', async () => {
    mockUseMobileUpdateQuery.mockReturnValue(MANDATORY);
    const { result } = await render();
    await waitFor(() => expect(result.current.isVisible).toBe(true));
    await act(async () => {
      result.current.openUpdate();
    });
    expect(result.current.isHolding).toBe(true);
  });

  it('holds them for the optional one at app start, until it is answered', async () => {
    mockUseMobileUpdateQuery.mockReturnValue(OPTIONAL);
    const { result } = await render();
    await waitFor(() => expect(result.current.isVisible).toBe(true));
    expect(result.current.isHolding).toBe(true);
    await act(async () => {
      result.current.dismiss();
    });
    expect(result.current.isHolding).toBe(false);
  });

  it('waits its turn after a payment instead of holding what is up', async () => {
    mockStore.optionalUpdateDismissal = { currentSupported: 1300 };
    mockUseMobileUpdateQuery.mockReturnValue(OPTIONAL);
    const { result, rerender } = await render();
    await act(async () => {});
    expect(result.current.isHolding).toBe(false);

    await rerender({ ...baseProps, isBlocked: true, latestTransaction: payment('tx-2') });
    expect(result.current.isHolding).toBe(false);
    expect(result.current.isVisible).toBe(false);
    await rerender({ ...baseProps, latestTransaction: payment('tx-2') });
    expect(result.current.isVisible).toBe(true);
  });
});
