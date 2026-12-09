import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import type * as React from 'react';
import { Linking, Text as ReactNativeText, TouchableOpacity, View } from 'react-native';

import { flushEffects } from '../../../__tests__/helpers/flush-effects';

jest.mock('@app/components/animations', () => ({
  useDropInOutAnimation: () => ({
    opacity: { _value: 1 },
    translateY: { _value: 0 },
  }),
}));

import { BulletinsCard } from '@app/components/notifications/bulletins';
import { testBulletinsStore } from '@app/components/notifications/test-bulletins-store';
import { BulletinsDocument, type BulletinsQuery, type Icon } from '@app/graphql/generated';

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({ LL: { common: { close: () => 'Close' } } }),
}));

const mockAck = jest.fn(() => Promise.resolve());
const mockRefetchQueries = jest.fn();

jest.mock('@apollo/client/react', () => ({
  ...jest.requireActual('@apollo/client/react'),
  useApolloClient: () => ({
    refetchQueries: mockRefetchQueries,
  }),
}));

jest.mock('@app/graphql/generated', () => {
  const actual = jest.requireActual('@app/graphql/generated');
  return {
    ...actual,
    useStatefulNotificationAcknowledgeMutation: jest.fn(() => [mockAck, { loading: false }]),
  };
});

type MockCardInfo = {
  title: string;
  text: string;
  icon?: string;
  action?: () => Promise<void>;
  loading?: boolean;
  dismissAction?: () => void;
};
let mockCardInfo: MockCardInfo | undefined;

jest.mock('@app/components/notifications', () => ({
  useNotifications: () => ({
    cardInfo: mockCardInfo,
    notifyModal: jest.fn(),
    notifyCard: jest.fn(),
  }),
}));

jest.mock('@rn-vui/themed', () => ({
  Text: (props: React.ComponentProps<typeof ReactNativeText>) => <ReactNativeText {...props} />,
  useTheme: () => ({
    theme: {
      colors: {
        primary: 'primary',
        grey5: 'grey5',
        grey2: 'grey2',
        black: 'black',
        white: 'white',
      },
    },
  }),
  makeStyles: () => () => ({}),
}));

jest.mock('@app/components/atomic/blink-icon', () => ({
  BlinkIcon: ({ name, ...props }: { name: string }) => (
    <View {...props} testID={`blink-icon-${name}`} />
  ),
}));

jest.mock('@app/components/atomic/blink-icon-button', () => ({
  BlinkIconButton: ({ name, onPress }: { name: string; onPress?: () => void }) => (
    <TouchableOpacity testID={`icon-button-${name}`} onPress={onPress} />
  ),
}));

jest.mock('@app/components/atomic/blink-primary-button', () => ({
  BlinkPrimaryButton: ({ title, onPress }: { title: string; onPress?: () => void }) => (
    <TouchableOpacity testID="primary-button" onPress={onPress}>
      <ReactNativeText>{title}</ReactNativeText>
    </TouchableOpacity>
  ),
}));

const makeBulletin = (overrides: Record<string, unknown> = {}) => ({
  __typename: 'StatefulNotification' as const,
  id: 'notif-1',
  title: 'Test Bulletin',
  body: 'Test body text',
  createdAt: 1700000000,
  acknowledgedAt: null,
  bulletinEnabled: true,
  icon: null,
  action: null,
  ...overrides,
});

const makeBulletinsQuery = (bulletins: ReturnType<typeof makeBulletin>[]): BulletinsQuery => ({
  __typename: 'Query',
  me: {
    __typename: 'User',
    id: 'user-1',
    unacknowledgedStatefulNotificationsWithBulletinEnabled: {
      __typename: 'StatefulNotificationConnection',
      pageInfo: {
        __typename: 'PageInfo',
        endCursor: null,
        hasNextPage: false,
        hasPreviousPage: false,
        startCursor: null,
      },
      edges: bulletins.map((node) => ({
        __typename: 'StatefulNotificationEdge' as const,
        cursor: node.id,
        node,
      })),
    },
  },
});

beforeEach(() => {
  jest.clearAllMocks();
  testBulletinsStore.clear();
  mockCardInfo = undefined;
});

describe('BulletinsCard', () => {
  it('returns null when loading', async () => {
    const { toJSON } = await render(<BulletinsCard loading={true} bulletins={undefined} />);

    expect(toJSON()).toBeNull();
  });

  it('renders bulletin title and body', async () => {
    const bulletins = makeBulletinsQuery([makeBulletin()]);
    const { getByText } = await render(<BulletinsCard loading={false} bulletins={bulletins} />);

    expect(getByText('Test Bulletin')).toBeTruthy();
    expect(getByText('Test body text')).toBeTruthy();
  });

  it('renders button when action has label', async () => {
    const bulletins = makeBulletinsQuery([
      makeBulletin({
        action: {
          __typename: 'OpenExternalLinkAction',
          url: 'https://example.com',
          label: 'Deposit now',
        },
      }),
    ]);
    const { getByText, queryByTestId } = await render(
      <BulletinsCard loading={false} bulletins={bulletins} />,
    );

    expect(queryByTestId('primary-button')).toBeTruthy();
    expect(getByText('Deposit now')).toBeTruthy();
  });

  it('does not render button when action has no label', async () => {
    const bulletins = makeBulletinsQuery([makeBulletin()]);
    const { queryByTestId } = await render(<BulletinsCard loading={false} bulletins={bulletins} />);

    expect(queryByTestId('primary-button')).toBeNull();
  });

  it('converts icon enum to lowercase kebab-case', async () => {
    const bulletins = makeBulletinsQuery([makeBulletin({ icon: 'PAYMENT_SUCCESS' as Icon })]);
    const { queryByTestId } = await render(<BulletinsCard loading={false} bulletins={bulletins} />);

    expect(queryByTestId('blink-icon-payment-success')).toBeTruthy();
  });

  it('replaces every underscore in a multi-word icon enum', async () => {
    const bulletins = makeBulletinsQuery([
      makeBulletin({ icon: 'WARNING_WITH_BACKGROUND' as Icon }),
    ]);
    const { queryByTestId } = await render(<BulletinsCard loading={false} bulletins={bulletins} />);

    expect(queryByTestId('blink-icon-warning-with-background')).toBeTruthy();
  });

  it('does not render icon when icon is null', async () => {
    const bulletins = makeBulletinsQuery([makeBulletin()]);
    const { queryByTestId } = await render(<BulletinsCard loading={false} bulletins={bulletins} />);

    expect(queryByTestId(/blink-icon/)).toBeNull();
  });

  it('calls ack and opens deep link on action press', async () => {
    const bulletins = makeBulletinsQuery([
      makeBulletin({
        action: { __typename: 'OpenDeepLinkAction', deepLink: 'settings' },
      }),
    ]);
    const { getByText } = await render(<BulletinsCard loading={false} bulletins={bulletins} />);

    await fireEvent.press(getByText('Test Bulletin'));

    await waitFor(() => {
      expect(mockAck).toHaveBeenCalledWith({
        variables: { input: { notificationId: 'notif-1' } },
      });
      expect(Linking.openURL).toHaveBeenCalledWith('blink:/settings');
    });
  });

  it('calls ack and opens external URL on action press', async () => {
    const bulletins = makeBulletinsQuery([
      makeBulletin({
        action: { __typename: 'OpenExternalLinkAction', url: 'https://example.com' },
      }),
    ]);
    const { getByText } = await render(<BulletinsCard loading={false} bulletins={bulletins} />);

    await fireEvent.press(getByText('Test Bulletin'));

    await waitFor(() => {
      expect(mockAck).toHaveBeenCalled();
      expect(Linking.openURL).toHaveBeenCalledWith('https://example.com');
    });
  });

  it('calls ack on dismiss without opening any link', async () => {
    const bulletins = makeBulletinsQuery([makeBulletin()]);
    const { getByTestId } = await render(<BulletinsCard loading={false} bulletins={bulletins} />);

    await fireEvent.press(getByTestId('icon-button-close'));

    expect(mockAck).toHaveBeenCalledWith({
      variables: { input: { notificationId: 'notif-1' } },
    });
    expect(Linking.openURL).not.toHaveBeenCalled();
    await flushEffects();
  });

  it('renders multiple bulletins', async () => {
    const bulletins = makeBulletinsQuery([
      makeBulletin({ id: 'notif-1', title: 'First' }),
      makeBulletin({ id: 'notif-2', title: 'Second' }),
    ]);
    const { getByText } = await render(<BulletinsCard loading={false} bulletins={bulletins} />);

    expect(getByText('First')).toBeTruthy();
    expect(getByText('Second')).toBeTruthy();
  });

  it('returns null when bulletins is undefined and no cardInfo', async () => {
    const { toJSON } = await render(<BulletinsCard loading={false} bulletins={undefined} />);

    expect(toJSON()).toBeNull();
  });

  it('refetches bulletins once the dismiss animation has played', async () => {
    jest.useFakeTimers();
    try {
      const bulletins = makeBulletinsQuery([makeBulletin()]);
      const { getByTestId } = await render(<BulletinsCard loading={false} bulletins={bulletins} />);

      await fireEvent.press(getByTestId('icon-button-close'));
      await act(async () => {
        await Promise.resolve();
      });

      await act(() => {
        jest.advanceTimersByTime(119);
      });
      expect(mockRefetchQueries).not.toHaveBeenCalled();

      await act(() => {
        jest.advanceTimersByTime(1);
      });
      expect(mockRefetchQueries).toHaveBeenCalledWith({ include: [BulletinsDocument] });
    } finally {
      jest.useRealTimers();
    }
  });

  it('logs and stops when acknowledging fails, without refetching', async () => {
    const error = new Error('ack failed');
    mockAck.mockImplementationOnce(() => Promise.reject(error));
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
    jest.useFakeTimers();
    try {
      const bulletins = makeBulletinsQuery([makeBulletin()]);
      const { getByTestId, getByText } = await render(
        <BulletinsCard loading={false} bulletins={bulletins} />,
      );

      await fireEvent.press(getByTestId('icon-button-close'));
      await act(async () => {
        await Promise.resolve();
      });
      await act(() => {
        jest.runOnlyPendingTimers();
      });

      expect(consoleError).toHaveBeenCalledWith('Failed to acknowledge notification', error);
      expect(mockRefetchQueries).not.toHaveBeenCalled();
      expect(getByText('Test Bulletin')).toBeTruthy();
    } finally {
      jest.useRealTimers();
      consoleError.mockRestore();
    }
  });

  it('does not open any link when a bulletin without an action is pressed', async () => {
    const bulletins = makeBulletinsQuery([makeBulletin()]);
    const { getByText } = await render(<BulletinsCard loading={false} bulletins={bulletins} />);

    await fireEvent.press(getByText('Test Bulletin'));

    await waitFor(() => {
      expect(mockAck).toHaveBeenCalledWith({
        variables: { input: { notificationId: 'notif-1' } },
      });
    });
    expect(Linking.openURL).not.toHaveBeenCalled();
  });

  it('falls back to the notification card when there are no bulletins', async () => {
    const action = jest.fn(() => Promise.resolve());
    const dismissAction = jest.fn();
    mockCardInfo = {
      title: 'Card title',
      text: 'Card text',
      icon: 'info',
      action,
      dismissAction,
    };
    const { getByText, getByTestId } = await render(
      <BulletinsCard loading={false} bulletins={makeBulletinsQuery([])} />,
    );

    expect(getByText('Card title')).toBeTruthy();
    expect(getByText('Card text')).toBeTruthy();
    expect(getByTestId('blink-icon-info')).toBeTruthy();

    await fireEvent.press(getByText('Card title'));
    await waitFor(() => expect(action).toHaveBeenCalledTimes(1));

    await fireEvent.press(getByTestId('icon-button-close'));
    expect(dismissAction).toHaveBeenCalledTimes(1);
  });

  it('prefers bulletins over the notification card', async () => {
    mockCardInfo = { title: 'Card title', text: 'Card text' };
    const bulletins = makeBulletinsQuery([makeBulletin()]);
    const { getByText, queryByText } = await render(
      <BulletinsCard loading={false} bulletins={bulletins} />,
    );

    expect(getByText('Test Bulletin')).toBeTruthy();
    expect(queryByText('Card title')).toBeNull();
  });

  it('renders nothing while loading even when a notification card exists', async () => {
    mockCardInfo = { title: 'Card title', text: 'Card text' };
    const { toJSON } = await render(<BulletinsCard loading={true} bulletins={undefined} />);

    expect(toJSON()).toBeNull();
  });

  describe('test bulletins (__DEV__)', () => {
    it('renders test bulletins when no real bulletins exist', async () => {
      testBulletinsStore.add({
        id: 'test-1',
        title: 'Test Notification',
        body: 'This is a test',
        type: 'none',
      });

      const { getByText } = await render(<BulletinsCard loading={false} bulletins={undefined} />);

      expect(getByText('Test Notification')).toBeTruthy();
      expect(getByText('This is a test')).toBeTruthy();
    });

    it('renders test bulletins alongside real bulletins', async () => {
      testBulletinsStore.add({
        id: 'test-1',
        title: 'Dev Bulletin',
        body: 'Dev body',
        type: 'none',
      });

      const bulletins = makeBulletinsQuery([
        makeBulletin({ id: 'real-1', title: 'Real Bulletin' }),
      ]);

      const { getByText } = await render(<BulletinsCard loading={false} bulletins={bulletins} />);

      expect(getByText('Real Bulletin')).toBeTruthy();
      expect(getByText('Dev Bulletin')).toBeTruthy();
    });

    it('renders icon for deep-link test bulletin', async () => {
      testBulletinsStore.add({
        id: 'test-dl',
        title: 'Deep Link Test',
        body: 'Tap to open',
        icon: 'bitcoin',
        type: 'deep-link',
        deepLink: 'card/onboarding',
      });

      const { getByText, queryByTestId } = await render(
        <BulletinsCard loading={false} bulletins={undefined} />,
      );

      expect(getByText('Deep Link Test')).toBeTruthy();
      expect(queryByTestId('blink-icon-bitcoin')).toBeTruthy();
    });

    it('opens deep link on test bulletin action press', async () => {
      testBulletinsStore.add({
        id: 'test-dl',
        title: 'Deep Link Test',
        body: 'Tap to open',
        type: 'deep-link',
        deepLink: 'card/onboarding',
      });

      const { getByText } = await render(<BulletinsCard loading={false} bulletins={undefined} />);

      await fireEvent.press(getByText('Deep Link Test'));

      await waitFor(() => {
        expect(Linking.openURL).toHaveBeenCalledWith('blink:/card/onboarding');
      });
    });

    it('opens external URL on test bulletin action press', async () => {
      testBulletinsStore.add({
        id: 'test-ext',
        title: 'External Test',
        body: 'Tap to visit',
        type: 'external-link',
        url: 'https://www.blink.sv',
      });

      const { getByText } = await render(<BulletinsCard loading={false} bulletins={undefined} />);

      await fireEvent.press(getByText('External Test'));

      await waitFor(() => {
        expect(Linking.openURL).toHaveBeenCalledWith('https://www.blink.sv');
      });
    });

    it('removes test bulletin on dismiss', async () => {
      testBulletinsStore.add({
        id: 'test-dismiss',
        title: 'Dismissable',
        body: 'Dismiss me',
        type: 'none',
      });

      const { getByTestId } = await render(<BulletinsCard loading={false} bulletins={undefined} />);

      await fireEvent.press(getByTestId('icon-button-close'));

      await waitFor(() => {
        expect(testBulletinsStore.getSnapshot()).toEqual([]);
      });
    });

    it('does not render button for no-action test bulletin', async () => {
      testBulletinsStore.add({
        id: 'test-none',
        title: 'No Action',
        body: 'Just info',
        type: 'none',
      });

      const { queryByTestId } = await render(
        <BulletinsCard loading={false} bulletins={undefined} />,
      );

      expect(queryByTestId('primary-button')).toBeNull();
    });

    it('renders icon for test bulletin with icon', async () => {
      testBulletinsStore.add({
        id: 'test-icon',
        title: 'With Icon',
        body: 'Has icon',
        icon: 'info',
        type: 'none',
      });

      const { queryByTestId } = await render(
        <BulletinsCard loading={false} bulletins={undefined} />,
      );

      expect(queryByTestId('blink-icon-info')).toBeTruthy();
    });
  });
});
