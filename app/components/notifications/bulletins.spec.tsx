import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import type * as React from 'react';
import { Linking, Text as ReactNativeText, TouchableOpacity, View } from 'react-native';

import { flushEffects } from '../../../__tests__/helpers/flush-effects';

/** Records whether the list is asked to stay visible, the one thing the animation reads. */
const mockDropInOut = jest.fn((_options: { visible: boolean }) => ({
  opacity: { _value: 1 },
  translateY: { _value: 0 },
}));
jest.mock('@app/components/animations', () => ({
  useDropInOutAnimation: (options: { visible: boolean }) => mockDropInOut(options),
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

/** Persistent bulletins on, the rollout this card is built for; the flag's own tests
 *  switch it off. */
const mockRemoteConfig = { persistentBulletinsEnabled: true };
jest.mock('@app/config/feature-flags-context', () => {
  const actual = jest.requireActual('@app/config/feature-flags-context');
  return {
    ...actual,
    useRemoteConfig: () => ({ ...actual.defaultRemoteConfig, ...mockRemoteConfig }),
  };
});

jest.mock('@app/graphql/generated', () => {
  const actual = jest.requireActual('@app/graphql/generated');
  return {
    ...actual,
    useStatefulNotificationAcknowledgeMutation: jest.fn(() => [mockAck, { loading: false }]),
  };
});

/** What the app itself asked the home to show, when the server sent no bulletin. */
const mockCardInfo: { current: Record<string, unknown> | undefined } = {
  current: undefined,
};

jest.mock('@app/components/notifications', () => ({
  useNotifications: () => ({
    cardInfo: mockCardInfo.current,
    notifyModal: jest.fn(),
    notifyCard: jest.fn(),
  }),
}));

jest.mock('@rn-vui/themed', () => ({
  Text: (props: React.ComponentProps<typeof ReactNativeText>) => <ReactNativeText {...props} />,
  useTheme: () => ({
    theme: {
      colors: {
        accent: 'accent',
        surfaceInteractive: 'surfaceInteractive',
        textMuted: 'textMuted',
        textOnBackground: 'textOnBackground',
        backgroundDefault: 'backgroundDefault',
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

/** A bulletin as the home's query returns it, so a field dropped from the query or the
 *  generated types is a compile error here rather than a green suite. */
type BulletinNode = NonNullable<
  BulletinsQuery['me']
>['unacknowledgedStatefulNotificationsWithBulletinEnabled']['edges'][number]['node'];

const makeBulletin = (overrides: Partial<BulletinNode> = {}): BulletinNode => ({
  __typename: 'StatefulNotification' as const,
  id: 'notif-1',
  title: 'Test Bulletin',
  body: 'Test body text',
  createdAt: 1700000000,
  acknowledgedAt: null,
  bulletinEnabled: true,
  dismissible: true,
  icon: null,
  action: null,
  ...overrides,
});

const makeBulletinsQuery = (bulletins: BulletinNode[]): BulletinsQuery => ({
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
  /** Reset, not only cleared: a one-shot rejection a test queued and did not use must
   *  not leak into the next one. */
  mockAck.mockReset();
  mockAck.mockImplementation(() => Promise.resolve());
  testBulletinsStore.clear();
  mockCardInfo.current = undefined;
  mockRemoteConfig.persistentBulletinsEnabled = true;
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
        action: { __typename: 'OpenDeepLinkAction', label: null, deepLink: 'settings' },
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
        action: { __typename: 'OpenExternalLinkAction', label: null, url: 'https://example.com' },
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

  /** The server keeps such a bulletin up until it retires it itself; the app offers no
   *  way to close it and does not acknowledge it on a tap either. */
  describe('a bulletin that is not dismissible', () => {
    it('offers no close control', async () => {
      const bulletins = makeBulletinsQuery([makeBulletin({ dismissible: false })]);
      const { getByText, queryByTestId } = await render(
        <BulletinsCard loading={false} bulletins={bulletins} />,
      );

      expect(getByText('Test Bulletin')).toBeTruthy();
      expect(queryByTestId('icon-button-close')).toBeNull();
    });

    /** A standing notice with no link has nothing to open and nothing to acknowledge, so
     *  it is an inert card: no press feedback, no button role, no dead press. */
    it('is an inert card when it has no link', async () => {
      const bulletins = makeBulletinsQuery([makeBulletin({ dismissible: false })]);
      const rendered = await render(<BulletinsCard loading={false} bulletins={bulletins} />);

      expect(rendered.getByText('Test Bulletin')).toBeTruthy();
      // A TouchableOpacity is a host View with responder handlers; a plain View has none.
      expect(
        rendered.container.queryAll(
          (node) => node.type === 'View' && typeof node.props.onResponderRelease === 'function',
        ),
      ).toHaveLength(0);

      await fireEvent.press(rendered.getByText('Test Bulletin'));
      expect(Linking.openURL).not.toHaveBeenCalled();
      expect(mockAck).not.toHaveBeenCalled();
    });

    /** What the feature promises: pressing it opens its link and leaves it in place, and
     *  the list the server sends back afterwards still carries it. */
    it('is still on the home after a press and the refetch that follows', async () => {
      const bulletin = makeBulletin({
        dismissible: false,
        action: { __typename: 'OpenDeepLinkAction', label: null, deepLink: 'settings' },
      });
      const { getByText, rerender } = await render(
        <BulletinsCard loading={false} bulletins={makeBulletinsQuery([bulletin])} />,
      );

      await fireEvent.press(getByText('Test Bulletin'));
      await flushEffects();
      await rerender(
        <BulletinsCard loading={false} bulletins={makeBulletinsQuery([{ ...bulletin }])} />,
      );

      expect(mockAck).not.toHaveBeenCalled();
      expect(getByText('Test Bulletin')).toBeTruthy();
    });

    it('opens its deep link on press without acknowledging it', async () => {
      const bulletins = makeBulletinsQuery([
        makeBulletin({
          dismissible: false,
          action: { __typename: 'OpenDeepLinkAction', label: null, deepLink: 'settings' },
        }),
      ]);
      const { getByText } = await render(<BulletinsCard loading={false} bulletins={bulletins} />);

      await fireEvent.press(getByText('Test Bulletin'));
      await flushEffects();

      expect(Linking.openURL).toHaveBeenCalledWith('blink:/settings');
      expect(mockAck).not.toHaveBeenCalled();
      expect(mockRefetchQueries).not.toHaveBeenCalled();
    });

    it('opens its external link on press without acknowledging it', async () => {
      const bulletins = makeBulletinsQuery([
        makeBulletin({
          dismissible: false,
          action: { __typename: 'OpenExternalLinkAction', label: null, url: 'https://example.com' },
        }),
      ]);
      const { getByText } = await render(<BulletinsCard loading={false} bulletins={bulletins} />);

      await fireEvent.press(getByText('Test Bulletin'));
      await flushEffects();

      expect(Linking.openURL).toHaveBeenCalledWith('https://example.com');
      expect(mockAck).not.toHaveBeenCalled();
    });

    /** The one kept up goes on top, whatever arrived after it: a closable bulletin sent
     *  later sits under it rather than pushing it down or out, and older closable ones
     *  do not stack. */
    it('puts the one it keeps up on top of the newest closable one', async () => {
      const bulletins = makeBulletinsQuery([
        makeBulletin({ id: 'notif-3', title: 'Newer promo', dismissible: true }),
        makeBulletin({ id: 'notif-2', title: 'Older promo', dismissible: true }),
        makeBulletin({ id: 'notif-1', title: 'Stays', dismissible: false }),
        makeBulletin({ id: 'notif-0', title: 'Older notice', dismissible: false }),
      ]);
      const { queryByText, getAllByText } = await render(
        <BulletinsCard loading={false} bulletins={bulletins} />,
      );

      expect(getAllByText(/Newer promo|Stays/).map((node) => node.props.children)).toEqual([
        'Stays',
        'Newer promo',
      ]);
      expect(queryByText('Older promo')).toBeNull();
      expect(queryByText('Older notice')).toBeNull();
    });

    it('shows the one it keeps up alone when nothing closable came with it', async () => {
      const bulletins = makeBulletinsQuery([
        makeBulletin({ id: 'notif-2', title: 'Stays', dismissible: false }),
        makeBulletin({ id: 'notif-1', title: 'Older notice', dismissible: false }),
      ]);
      const { getByText, queryByText } = await render(
        <BulletinsCard loading={false} bulletins={bulletins} />,
      );

      expect(getByText('Stays')).toBeTruthy();
      expect(queryByText('Older notice')).toBeNull();
    });

    /** Acknowledging one card spins that card alone; the one kept up stays readable. */
    it('shows the spinner on the card being closed only', async () => {
      let release: () => void = () => {};
      mockAck.mockImplementation(
        () =>
          new Promise<void>((resolve) => {
            release = resolve;
          }),
      );
      const bulletins = makeBulletinsQuery([
        makeBulletin({ id: 'notif-1', title: 'Stays', dismissible: false }),
        makeBulletin({ id: 'notif-2', title: 'Closable', dismissible: true }),
      ]);
      const rendered = await render(<BulletinsCard loading={false} bulletins={bulletins} />);

      // The press's act only settles once the ack does, so it is started, not awaited,
      // and the in-flight state is asserted while the ack is still unresolved.
      const pressing = fireEvent.press(rendered.getByTestId('icon-button-close'));
      await waitFor(() =>
        expect(
          rendered.container.queryAll((node) => node.type === 'ActivityIndicator'),
        ).toHaveLength(1),
      );
      expect(rendered.getByText('Stays')).toBeTruthy();
      expect(rendered.queryByText('Closable')).toBeNull();

      await act(async () => {
        release();
        await pressing;
      });
      expect(rendered.container.queryAll((node) => node.type === 'ActivityIndicator')).toHaveLength(
        0,
      );
    });

    /** Closing one of two cards must not take the one that stays out with it: the list
     *  animates out only when the card closed was the last one shown. */
    it('keeps the list up when a card closes next to one that stays', async () => {
      const bulletins = makeBulletinsQuery([
        makeBulletin({ id: 'notif-1', title: 'Stays', dismissible: false }),
        makeBulletin({ id: 'notif-2', title: 'Closable', dismissible: true }),
      ]);
      const { getByTestId } = await render(<BulletinsCard loading={false} bulletins={bulletins} />);

      await fireEvent.press(getByTestId('icon-button-close'));
      await flushEffects();

      expect(mockDropInOut).toHaveBeenLastCalledWith(expect.objectContaining({ visible: true }));
      expect(mockRefetchQueries).toHaveBeenCalledWith({
        include: [expect.objectContaining({ kind: 'Document' })],
      });
    });

    it('stays on the home next to a dismissible one, which keeps its close control', async () => {
      const bulletins = makeBulletinsQuery([
        makeBulletin({ id: 'notif-1', title: 'Stays', dismissible: false }),
        makeBulletin({ id: 'notif-2', title: 'Closable', dismissible: true }),
      ]);
      const { getByText, getAllByTestId } = await render(
        <BulletinsCard loading={false} bulletins={bulletins} />,
      );

      expect(getByText('Stays')).toBeTruthy();
      expect(getByText('Closable')).toBeTruthy();
      expect(getAllByTestId('icon-button-close')).toHaveLength(1);
    });
  });

  /** The card is gone only once the server has taken the acknowledgement: a failed one
   *  leaves it in place, and a successful one refetches the list after the exit animation. */
  describe('acknowledging', () => {
    afterEach(() => {
      jest.useRealTimers();
    });

    it('keeps the bulletin and says so in the log when the acknowledgement fails', async () => {
      const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
      mockAck.mockRejectedValueOnce(new Error('offline'));
      const bulletins = makeBulletinsQuery([makeBulletin()]);
      const { getByTestId, getByText } = await render(
        <BulletinsCard loading={false} bulletins={bulletins} />,
      );

      await fireEvent.press(getByTestId('icon-button-close'));
      await flushEffects();

      expect(getByText('Test Bulletin')).toBeTruthy();
      expect(mockRefetchQueries).not.toHaveBeenCalled();
      expect(consoleError).toHaveBeenCalledWith(
        'Failed to acknowledge notification',
        expect.any(Error),
      );
      consoleError.mockRestore();
    });

    it('refetches the bulletins once the exit animation has run', async () => {
      jest.useFakeTimers();
      const bulletins = makeBulletinsQuery([makeBulletin()]);
      const { getByTestId } = await render(<BulletinsCard loading={false} bulletins={bulletins} />);

      await fireEvent.press(getByTestId('icon-button-close'));
      await act(async () => {});
      expect(mockRefetchQueries).not.toHaveBeenCalled();

      await act(() => {
        jest.runOnlyPendingTimers();
      });

      expect(mockRefetchQueries).toHaveBeenCalledWith({
        include: [expect.objectContaining({ kind: 'Document' })],
      });
    });
  });

  /** Closable bulletins do not stack: the newest one the server sent is the one shown. */
  it('shows only the newest of several closable bulletins', async () => {
    const bulletins = makeBulletinsQuery([
      makeBulletin({ id: 'notif-2', title: 'Newest' }),
      makeBulletin({ id: 'notif-1', title: 'Older' }),
    ]);
    const { getByText, queryByText } = await render(
      <BulletinsCard loading={false} bulletins={bulletins} />,
    );

    expect(getByText('Newest')).toBeTruthy();
    expect(queryByText('Older')).toBeNull();
  });

  /** The rollout switch: off, a bulletin marked as not dismissible is treated like any
   *  other, so a card stuck on every home by mistake can be closed without a release. */
  describe('with persistent bulletins switched off', () => {
    beforeEach(() => {
      mockRemoteConfig.persistentBulletinsEnabled = false;
    });

    it('gives a bulletin marked as not dismissible its close control back', async () => {
      const bulletins = makeBulletinsQuery([makeBulletin({ dismissible: false })]);
      const { getByTestId } = await render(<BulletinsCard loading={false} bulletins={bulletins} />);

      await fireEvent.press(getByTestId('icon-button-close'));
      await flushEffects();

      expect(mockAck).toHaveBeenCalledWith({
        variables: { input: { notificationId: 'notif-1' } },
      });
    });

    it('acknowledges it on a press, as any closable bulletin', async () => {
      const bulletins = makeBulletinsQuery([
        makeBulletin({
          dismissible: false,
          action: { __typename: 'OpenDeepLinkAction', label: null, deepLink: 'settings' },
        }),
      ]);
      const { getByText } = await render(<BulletinsCard loading={false} bulletins={bulletins} />);

      await fireEvent.press(getByText('Test Bulletin'));
      await flushEffects();

      expect(Linking.openURL).toHaveBeenCalledWith('blink:/settings');
      expect(mockAck).toHaveBeenCalledTimes(1);
    });

    it('shows only the newest bulletin, whichever it is', async () => {
      const bulletins = makeBulletinsQuery([
        makeBulletin({ id: 'notif-2', title: 'Newest', dismissible: true }),
        makeBulletin({ id: 'notif-1', title: 'Kept up', dismissible: false }),
      ]);
      const { getByText, queryByText } = await render(
        <BulletinsCard loading={false} bulletins={bulletins} />,
      );

      expect(getByText('Newest')).toBeTruthy();
      expect(queryByText('Kept up')).toBeNull();
    });
  });

  /** With nothing from the server, the card the app itself asked for is what shows. */
  it("falls back to the app's own card when no bulletin came from the server", async () => {
    mockCardInfo.current = {
      title: 'Local card',
      text: 'Shown by the app',
      action: async () => {},
      dismissAction: () => {},
    };

    const { getByText } = await render(<BulletinsCard loading={false} bulletins={undefined} />);

    expect(getByText('Local card')).toBeTruthy();
    expect(getByText('Shown by the app')).toBeTruthy();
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
    mockCardInfo.current = {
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
    mockCardInfo.current = { title: 'Card title', text: 'Card text' };
    const bulletins = makeBulletinsQuery([makeBulletin()]);
    const { getByText, queryByText } = await render(
      <BulletinsCard loading={false} bulletins={bulletins} />,
    );

    expect(getByText('Test Bulletin')).toBeTruthy();
    expect(queryByText('Card title')).toBeNull();
  });

  it('renders nothing while loading even when a notification card exists', async () => {
    mockCardInfo.current = { title: 'Card title', text: 'Card text' };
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
