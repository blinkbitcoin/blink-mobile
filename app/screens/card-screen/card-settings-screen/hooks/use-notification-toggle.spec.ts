import { NotificationChannel } from '@app/graphql/generated';
import {
  NotificationCategory,
  useNotificationToggle,
} from '@app/screens/card-screen/card-settings-screen/hooks';
import { act, renderHook } from '@testing-library/react-native';

const mockEnableMutate = jest.fn();
const mockDisableMutate = jest.fn();
const mockToastShow = jest.fn();
const mockUseNotificationSettingsQuery = jest.fn();
const mockUseEnableMutation = jest.fn();
const mockUseDisableMutation = jest.fn();
const mockIsAuthed = jest.fn();

/** The settings the server answers, with the categories it holds off. */
const settingsWith = (disabledCategories: string[]) => ({
  me: {
    defaultAccount: {
      id: 'account-1',
      notificationSettings: {
        push: {
          enabled: true,
          disabledCategories,
        },
      },
    },
  },
});
const settingsData = settingsWith(['Marketing']);

type OptimisticFn = (vars: { input: { category: string } }) => unknown;
const enableOptions = (): { optimisticResponse?: OptimisticFn } =>
  mockUseEnableMutation.mock.calls[mockUseEnableMutation.mock.calls.length - 1][0];
const disableOptions = (): { optimisticResponse?: OptimisticFn } =>
  mockUseDisableMutation.mock.calls[mockUseDisableMutation.mock.calls.length - 1][0];
const optimisticResponseOf = (options: { optimisticResponse?: OptimisticFn }): OptimisticFn => {
  const { optimisticResponse } = options;
  if (!optimisticResponse) throw new Error('optimisticResponse was not provided');
  return optimisticResponse;
};

jest.mock('@app/graphql/generated', () => ({
  ...jest.requireActual('@app/graphql/generated'),
  useNotificationSettingsQuery: (opts: unknown) => mockUseNotificationSettingsQuery(opts),
  useAccountEnableNotificationCategoryMutation: (opts: unknown) => {
    mockUseEnableMutation(opts);
    return [mockEnableMutate];
  },
  useAccountDisableNotificationCategoryMutation: (opts: unknown) => {
    mockUseDisableMutation(opts);
    return [mockDisableMutate];
  },
}));

jest.mock('@app/graphql/is-authed-context', () => ({
  useIsAuthed: () => mockIsAuthed(),
}));

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({
    LL: {
      CardFlow: {
        CardSettings: {
          notificationToggleError: () => 'Failed to update notification settings',
        },
      },
    },
  }),
}));

jest.mock('@app/utils/toast', () => ({
  toastShow: (...args: readonly unknown[]) => mockToastShow(...args),
}));

describe('useNotificationToggle', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockIsAuthed.mockReturnValue(true);
    mockUseNotificationSettingsQuery.mockReturnValue({ data: settingsData });
  });

  it('reads notification settings cache-first while authenticated', async () => {
    await renderHook(() => useNotificationToggle());

    expect(mockUseNotificationSettingsQuery).toHaveBeenCalledWith({
      fetchPolicy: 'cache-first',
      skip: false,
    });
  });

  it('skips the settings query when not authenticated', async () => {
    mockIsAuthed.mockReturnValue(false);

    await renderHook(() => useNotificationToggle());

    expect(mockUseNotificationSettingsQuery).toHaveBeenCalledWith({
      fetchPolicy: 'cache-first',
      skip: true,
    });
  });

  it('reports every category as disabled when settings are not loaded', async () => {
    mockUseNotificationSettingsQuery.mockReturnValue({ data: undefined });

    const { result } = await renderHook(() => useNotificationToggle());

    expect(result.current.isCategoryEnabled(NotificationCategory.CardAlerts)).toBe(false);
    expect(result.current.isCategoryEnabled(NotificationCategory.Marketing)).toBe(false);
  });

  it('passes no optimistic response when settings are not loaded', async () => {
    mockUseNotificationSettingsQuery.mockReturnValue({ data: undefined });

    await renderHook(() => useNotificationToggle());

    expect(enableOptions()).toEqual({ optimisticResponse: undefined });
    expect(disableOptions()).toEqual({ optimisticResponse: undefined });
  });

  it('passes no optimistic response when the account has no notification settings', async () => {
    mockUseNotificationSettingsQuery.mockReturnValue({
      data: { me: { defaultAccount: { id: 'account-1', notificationSettings: null } } },
    });

    await renderHook(() => useNotificationToggle());

    expect(enableOptions().optimisticResponse).toBeUndefined();
    expect(disableOptions().optimisticResponse).toBeUndefined();
  });

  it('builds an optimistic enable response that removes the category from disabled', async () => {
    await renderHook(() => useNotificationToggle());

    const response = optimisticResponseOf(enableOptions())({
      input: { category: 'Marketing' },
    });

    expect(response).toEqual({
      accountEnableNotificationCategory: {
        account: {
          id: 'account-1',
          notificationSettings: {
            push: {
              enabled: true,
              disabledCategories: [],
              __typename: 'NotificationChannelSettings',
            },
            __typename: 'NotificationSettings',
          },
          __typename: 'ConsumerAccount',
        },
        errors: [],
        __typename: 'AccountUpdateNotificationSettingsPayload',
      },
      __typename: 'Mutation',
    });
  });

  it('builds an optimistic disable response that appends the category to disabled', async () => {
    await renderHook(() => useNotificationToggle());

    const response = optimisticResponseOf(disableOptions())({
      input: { category: 'Payments' },
    });

    expect(response).toEqual({
      accountDisableNotificationCategory: {
        account: {
          id: 'account-1',
          notificationSettings: {
            push: {
              enabled: true,
              disabledCategories: ['Marketing', 'Payments'],
              __typename: 'NotificationChannelSettings',
            },
            __typename: 'NotificationSettings',
          },
          __typename: 'ConsumerAccount',
        },
        errors: [],
        __typename: 'AccountUpdateNotificationSettingsPayload',
      },
      __typename: 'Mutation',
    });
  });

  it('does not mutate the cached disabled categories when building a response', async () => {
    await renderHook(() => useNotificationToggle());

    optimisticResponseOf(disableOptions())({ input: { category: 'Payments' } });

    expect(settingsData.me.defaultAccount.notificationSettings.push.disabledCategories).toEqual([
      'Marketing',
    ]);
  });

  it('returns isCategoryEnabled and toggleCategory', async () => {
    const { result } = await renderHook(() => useNotificationToggle());

    expect(typeof result.current.isCategoryEnabled).toBe('function');
    expect(typeof result.current.toggleCategory).toBe('function');
  });

  it('isCategoryEnabled returns true for CardAlerts (not in disabledCategories)', async () => {
    const { result } = await renderHook(() => useNotificationToggle());

    expect(result.current.isCategoryEnabled(NotificationCategory.CardAlerts)).toBe(true);
  });

  it('isCategoryEnabled returns false for Marketing (in disabledCategories)', async () => {
    const { result } = await renderHook(() => useNotificationToggle());

    expect(result.current.isCategoryEnabled(NotificationCategory.Marketing)).toBe(false);
  });

  it('calls enable mutation when toggling on', async () => {
    const { result } = await renderHook(() => useNotificationToggle());

    await act(async () => {
      await result.current.toggleCategory(NotificationCategory.Marketing, true);
    });

    expect(mockEnableMutate).toHaveBeenCalledWith({
      variables: {
        input: { category: 'Marketing', channel: NotificationChannel.Push },
      },
    });
    expect(mockDisableMutate).not.toHaveBeenCalled();
  });

  it('calls disable mutation when toggling off', async () => {
    const { result } = await renderHook(() => useNotificationToggle());

    await act(async () => {
      await result.current.toggleCategory(NotificationCategory.CardAlerts, false);
    });

    expect(mockDisableMutate).toHaveBeenCalledWith({
      variables: {
        input: { category: 'CardAlerts', channel: NotificationChannel.Push },
      },
    });
    expect(mockEnableMutate).not.toHaveBeenCalled();
  });

  it('shows warning toast on mutation error', async () => {
    mockEnableMutate.mockRejectedValue(new Error('Network failure'));

    const { result } = await renderHook(() => useNotificationToggle());

    await act(async () => {
      await result.current.toggleCategory(NotificationCategory.Marketing, true);
    });

    expect(mockToastShow).toHaveBeenCalledWith(
      expect.objectContaining({
        message: 'Failed to update notification settings',
        type: 'warning',
      }),
    );
  });

  it('shows warning toast when the disable mutation fails', async () => {
    mockDisableMutate.mockRejectedValue(new Error('Network failure'));

    const { result } = await renderHook(() => useNotificationToggle());

    await act(async () => {
      await result.current.toggleCategory(NotificationCategory.CardAlerts, false);
    });

    expect(mockToastShow).toHaveBeenCalledTimes(1);
    expect(mockToastShow).toHaveBeenCalledWith(
      expect.objectContaining({
        message: 'Failed to update notification settings',
        type: 'warning',
      }),
    );
  });

  it('shows no toast when the mutation succeeds', async () => {
    mockEnableMutate.mockResolvedValue({
      data: { accountEnableNotificationCategory: { errors: [] } },
    });

    const { result } = await renderHook(() => useNotificationToggle());

    await act(async () => {
      await result.current.toggleCategory(NotificationCategory.Marketing, true);
    });

    expect(mockToastShow).not.toHaveBeenCalled();
  });

  /** Until the server knows a category (CardAlerts, blink #221), it answers the toggle
   *  with errors in the payload and leaves the settings as they were. */
  const refusals = [
    {
      turned: 'on',
      enabled: true,
      mutate: mockEnableMutate,
      field: 'accountEnableNotificationCategory',
    },
    {
      turned: 'off',
      enabled: false,
      mutate: mockDisableMutate,
      field: 'accountDisableNotificationCategory',
    },
  ];
  for (const { turned, enabled, mutate, field } of refusals) {
    it(`shows the warning toast when the server refuses turning a category ${turned}`, async () => {
      mutate.mockResolvedValue({
        data: { [field]: { errors: [{ message: 'Invalid category' }] } },
      });

      const { result } = await renderHook(() => useNotificationToggle());

      await act(async () => {
        await result.current.toggleCategory(NotificationCategory.CardAlerts, enabled);
      });

      expect(mockToastShow).toHaveBeenCalledWith(
        expect.objectContaining({
          message: 'Failed to update notification settings',
          type: 'warning',
        }),
      );
    });
  }

  it('shows no toast when the server takes the change', async () => {
    mockDisableMutate.mockResolvedValue({
      data: { accountDisableNotificationCategory: { errors: [] } },
    });

    const { result } = await renderHook(() => useNotificationToggle());

    await act(async () => {
      await result.current.toggleCategory(NotificationCategory.CardAlerts, false);
    });

    expect(mockToastShow).not.toHaveBeenCalled();
  });
  /** Cards are on staging only, so no member has the old card switch's Payments opt-out.
   *  An account that has one keeps it: the card switch reads its own category and leaves
   *  the account-wide Payments mute alone. */
  describe('with a legacy Payments opt-out from the old card switch', () => {
    beforeEach(() => {
      mockUseNotificationSettingsQuery.mockReturnValue({ data: settingsWith(['Payments']) });
    });

    it('reads the card alerts as on', async () => {
      const { result } = await renderHook(() => useNotificationToggle());

      expect(result.current.isCategoryEnabled(NotificationCategory.CardAlerts)).toBe(true);
    });

    it('turns only the card alerts off, and keeps the Payments mute', async () => {
      const { result } = await renderHook(() => useNotificationToggle());

      await act(async () => {
        await result.current.toggleCategory(NotificationCategory.CardAlerts, false);
      });

      expect(mockDisableMutate).toHaveBeenCalledTimes(1);
      expect(mockDisableMutate).toHaveBeenCalledWith({
        variables: {
          input: { category: 'CardAlerts', channel: NotificationChannel.Push },
        },
      });
      expect(mockEnableMutate).not.toHaveBeenCalled();
    });
  });
});
