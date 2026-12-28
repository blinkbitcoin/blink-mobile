import { NotificationChannel } from '@app/graphql/generated';
import theme from '@app/rne-theme/theme';
import {
  NotificationCategories,
  NotificationSettingsScreen,
} from '@app/screens/settings-screen/notifications-screen';
import { ThemeProvider } from '@rn-vui/themed';
import { act, render, screen } from '@testing-library/react-native';
import type React from 'react';

type MutationOptions = {
  optimisticResponse?: (vars: { input: { category: string; channel: string } }) => unknown;
};

const mockQuery = jest.fn();
const mockEnable = jest.fn();
const mockDisable = jest.fn();
const mutationOptions: { enable?: MutationOptions; disable?: MutationOptions } = {};

jest.mock('@app/graphql/generated', () => ({
  ...jest.requireActual('@app/graphql/generated'),
  useNotificationSettingsQuery: (options: unknown) => mockQuery(options),
  useAccountEnableNotificationCategoryMutation: (options: MutationOptions) => {
    mutationOptions.enable = options;
    return [mockEnable];
  },
  useAccountDisableNotificationCategoryMutation: (options: MutationOptions) => {
    mutationOptions.disable = options;
    return [mockDisable];
  },
}));

const mockIsAuthed = jest.fn();
jest.mock('@app/graphql/is-authed-context', () => ({
  useIsAuthed: () => mockIsAuthed(),
}));

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({
    LL: {
      NotificationSettingsScreen: {
        notificationCategories: {
          Payments: { title: () => 'Payments' },
          Circles: { title: () => 'Circles' },
          Price: { title: () => 'Price changes' },
          Marketing: { title: () => 'Features and updates' },
        },
        splashGroup: () => 'Incoming payments',
        incomingTransactionSplash: () => 'Show a splash screen',
        splashMinimum: () => 'Minimum amount (sats)',
      },
    },
  }),
}));

let mockSplashEnabled = true;
jest.mock(
  '@app/screens/receive-bitcoin-screen/incoming-transaction-splash/use-splash-settings',
  () => ({
    useSplashSettings: () => ({
      enabled: mockSplashEnabled,
      minSats: 100,
      setEnabled: jest.fn(),
      setMinSats: jest.fn(),
    }),
    toastSplashSetting: jest.fn(),
  }),
);

jest.mock('@app/components/screen', () => ({
  Screen: ({ children }: { children: React.ReactNode }) =>
    jest.requireActual('react').createElement('View', null, children),
}));

jest.mock('@app/components/atomic/blink-icon', () => ({
  BlinkIcon: (props: Record<string, unknown>) =>
    jest.requireActual('react').createElement('BlinkIcon', props),
}));

jest.mock('@app/components/atomic/switch', () => ({
  Switch: (props: Record<string, unknown>) =>
    jest.requireActual('react').createElement('Switch', props),
}));

const settingsData = (disabledCategories: string[]) => ({
  me: {
    id: 'user-id',
    defaultAccount: {
      id: 'account-id',
      notificationSettings: { push: { enabled: true, disabledCategories } },
    },
  },
});

const renderScreen = async () =>
  render(
    <ThemeProvider theme={theme}>
      <NotificationSettingsScreen />
    </ThemeProvider>,
  );

const switches = () => screen.container.queryAll((node) => node.type === 'Switch');

const switchValues = () => switches().map((node) => node.props.value);

const toggle = async (index: number, value: boolean) => {
  await act(async () => {
    await switches()[index].props.onValueChange(value);
  });
};

/** The rows with a switch, in order: the categories, then the splash toggle. */
const TITLES = [
  'Payments',
  'Circles',
  'Price changes',
  'Features and updates',
  'Show a splash screen',
];

describe('NotificationSettingsScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mutationOptions.enable = undefined;
    mutationOptions.disable = undefined;
    mockIsAuthed.mockReturnValue(true);
    mockSplashEnabled = true;
    mockQuery.mockReturnValue({ data: settingsData([]) });
    mockEnable.mockResolvedValue({});
    mockDisable.mockResolvedValue({});
  });

  it('exposes the four push categories', () => {
    expect(Object.values(NotificationCategories)).toEqual([
      'Payments',
      'Circles',
      'Price',
      'Marketing',
    ]);
  });

  it('lists one row per category with its icon and title, in order', async () => {
    await renderScreen();

    const iconNames = screen.container
      .queryAll((node) => node.type === 'BlinkIcon')
      .map((icon) => icon.props.name);
    // The categories, then the splash toggle in its own group.
    expect(iconNames).toEqual(['receive', 'people', 'graph', 'upgrade', 'receive']);
    for (const title of TITLES)
      expect(screen.getByText(title, { includeHiddenElements: true })).toBeTruthy();
  });

  it('gives a screen reader each title once, on its switch', async () => {
    await renderScreen();

    expect(switches().map((node) => node.props.accessibilityLabel)).toEqual(TITLES);
    for (const title of TITLES) expect(screen.queryByText(title)).toBeNull();
  });

  it('puts the splash toggle and its minimum in a group of their own', async () => {
    await renderScreen();

    expect(screen.getByText('Incoming payments')).toBeTruthy();
    expect(screen.getByText('Show a splash screen', { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByText('Minimum amount (sats)')).toBeTruthy();
  });

  it('drops the minimum row while the splash is off', async () => {
    mockSplashEnabled = false;

    await renderScreen();

    expect(screen.getByText('Show a splash screen', { includeHiddenElements: true })).toBeTruthy();
    expect(screen.queryByText('Minimum amount (sats)')).toBeNull();
  });

  it('reads the settings from the cache first while signed in', async () => {
    await renderScreen();

    expect(mockQuery).toHaveBeenCalledWith({ fetchPolicy: 'cache-first', skip: false });
  });

  it('skips the query while signed out and shows every category as on', async () => {
    mockIsAuthed.mockReturnValue(false);
    mockQuery.mockReturnValue({ data: undefined });

    await renderScreen();

    expect(mockQuery).toHaveBeenCalledWith({ fetchPolicy: 'cache-first', skip: true });
    expect(switchValues()).toEqual([true, true, true, true, true]);
    // Without settings there is nothing to build an optimistic answer from.
    expect(mutationOptions.enable?.optimisticResponse).toBeUndefined();
    expect(mutationOptions.disable?.optimisticResponse).toBeUndefined();
  });

  it('shows disabled categories as off', async () => {
    mockQuery.mockReturnValue({ data: settingsData(['Circles', 'Marketing']) });

    await renderScreen();

    expect(switchValues()).toEqual([true, false, true, false, true]);
  });

  it('enables a category on the push channel when its switch is turned on', async () => {
    mockQuery.mockReturnValue({ data: settingsData(['Price']) });
    await renderScreen();

    await toggle(2, true);

    expect(mockEnable).toHaveBeenCalledWith({
      variables: { input: { category: 'Price', channel: NotificationChannel.Push } },
    });
    expect(mockDisable).not.toHaveBeenCalled();
  });

  it('disables a category on the push channel when its switch is turned off', async () => {
    await renderScreen();

    await toggle(0, false);

    expect(mockDisable).toHaveBeenCalledWith({
      variables: { input: { category: 'Payments', channel: NotificationChannel.Push } },
    });
    expect(mockEnable).not.toHaveBeenCalled();
  });

  it('answers an enable optimistically by dropping the category from the disabled list', async () => {
    mockQuery.mockReturnValue({ data: settingsData(['Price', 'Circles']) });
    await renderScreen();

    const response = mutationOptions.enable?.optimisticResponse?.({
      input: { category: 'Price', channel: NotificationChannel.Push },
    });

    expect(response).toEqual({
      accountEnableNotificationCategory: {
        account: {
          id: 'account-id',
          notificationSettings: {
            push: {
              enabled: true,
              disabledCategories: ['Circles'],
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

  it('answers a disable optimistically by appending the category to the disabled list', async () => {
    mockQuery.mockReturnValue({ data: settingsData(['Circles']) });
    await renderScreen();

    const response = mutationOptions.disable?.optimisticResponse?.({
      input: { category: 'Payments', channel: NotificationChannel.Push },
    });

    expect(response).toEqual({
      accountDisableNotificationCategory: {
        account: {
          id: 'account-id',
          notificationSettings: {
            push: {
              // The optimistic payload always reports the channel as enabled.
              enabled: true,
              disabledCategories: ['Circles', 'Payments'],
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

  it('has no optimistic answer when the account id is missing', async () => {
    mockQuery.mockReturnValue({
      data: {
        me: {
          id: 'user-id',
          defaultAccount: {
            id: '',
            notificationSettings: { push: { enabled: true, disabledCategories: [] } },
          },
        },
      },
    });

    await renderScreen();

    expect(mutationOptions.enable?.optimisticResponse).toBeUndefined();
    expect(mutationOptions.disable?.optimisticResponse).toBeUndefined();
  });
});
