import {
  StatefulNotificationsDocument,
  UnacknowledgedNotificationCountDocument,
} from '@app/graphql/generated';
import { IsAuthedContextProvider } from '@app/graphql/is-authed-context';
import TypesafeI18n from '@app/i18n/i18n-react';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import theme from '@app/rne-theme/theme';
import { NotificationHistoryScreen } from '@app/screens/notification-history-screen/notification-history-screen';
import { ThemeProvider } from '@rn-vui/themed';
import { act, fireEvent, render } from '@testing-library/react-native';
import type React from 'react';

import { flushEffects } from '../../../__tests__/helpers/flush-effects';

const mockUseQuery = jest.fn();
const mockAcknowledge = jest.fn();
const mockRefetchQueries = jest.fn();
const mockIsFocused = jest.fn();

jest.mock('@app/graphql/generated', () => ({
  ...jest.requireActual('@app/graphql/generated'),
  useStatefulNotificationsQuery: (...args: unknown[]) => mockUseQuery(...args),
  useStatefulNotificationAcknowledgeMutation: () => [mockAcknowledge],
}));

jest.mock('@apollo/client/react', () => ({
  ...jest.requireActual('@apollo/client/react'),
  useApolloClient: () => ({ refetchQueries: mockRefetchQueries }),
}));

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useIsFocused: () => mockIsFocused(),
}));

jest.mock('react-native-gesture-handler', () => {
  const RN = jest.requireActual('react-native');
  return {
    ...jest.requireActual('react-native-gesture-handler'),
    FlatList: RN.FlatList,
    RefreshControl: RN.RefreshControl,
  };
});

jest.mock('@app/components/screen', () => ({
  Screen: ({ children }: { children: React.ReactNode }) => children,
}));

jest.mock('@app/screens/notification-history-screen/notification', () => {
  const RN = jest.requireActual('react-native');
  const ReactActual = jest.requireActual('react');
  return {
    Notification: ({ id, title }: { id: string; title: string }) =>
      ReactActual.createElement(RN.Text, { testID: `notification-${id}` }, title),
  };
});

loadLocale('en');

type Node = {
  id: string;
  title: string;
  acknowledgedAt: number | null;
  bulletinEnabled: boolean;
};

const node = (id: string, overrides: Partial<Node> = {}): Node => ({
  id,
  title: `Title ${id}`,
  acknowledgedAt: null,
  bulletinEnabled: false,
  ...overrides,
});

type PageInfo = { hasNextPage: boolean; endCursor: string | null } | undefined;

const queryResult = ({
  nodes,
  pageInfo = { hasNextPage: false, endCursor: null },
  loading = false,
  noData = false,
}: {
  nodes?: Node[];
  pageInfo?: PageInfo;
  loading?: boolean;
  noData?: boolean;
}) => ({
  data: noData
    ? undefined
    : { me: { statefulNotificationsWithoutBulletinEnabled: { nodes, pageInfo } } },
  fetchMore: mockFetchMore,
  refetch: mockRefetch,
  loading,
});

const mockFetchMore = jest.fn();
const mockRefetch = jest.fn();

const tree = (isAuthed = true) => (
  <ThemeProvider theme={theme}>
    <TypesafeI18n locale="en">
      <IsAuthedContextProvider value={isAuthed}>
        <NotificationHistoryScreen />
      </IsAuthedContextProvider>
    </TypesafeI18n>
  </ThemeProvider>
);

const deferred = () => {
  let resolve!: (value?: unknown) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};

const ackCalls = () =>
  mockAcknowledge.mock.calls.map(
    ([options]: [{ variables: { input: { notificationId: string } } }]) =>
      options.variables.input.notificationId,
  );

describe('NotificationHistoryScreen', () => {
  let consoleError: jest.SpyInstance;

  beforeEach(() => {
    jest.clearAllMocks();
    mockIsFocused.mockReturnValue(true);
    mockAcknowledge.mockResolvedValue({});
    mockRefetch.mockResolvedValue({});
    consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    consoleError.mockRestore();
  });

  it('skips the query when the user is not authed', async () => {
    mockUseQuery.mockReturnValue(queryResult({ noData: true }));

    await render(tree(false));

    expect(mockUseQuery).toHaveBeenCalledWith({ skip: true });
  });

  it('runs the query when the user is authed', async () => {
    mockUseQuery.mockReturnValue(queryResult({ nodes: [] }));

    await render(tree(true));

    expect(mockUseQuery).toHaveBeenCalledWith({ skip: false });
  });

  it('shows the empty message when there are no notifications', async () => {
    mockUseQuery.mockReturnValue(queryResult({ nodes: [] }));

    const { getByText } = await render(tree());

    expect(getByText("You don't have any notifications right now")).toBeTruthy();
    expect(mockAcknowledge).not.toHaveBeenCalled();
  });

  it('shows the empty message when there is no data at all', async () => {
    mockUseQuery.mockReturnValue(queryResult({ noData: true }));

    const { getByText } = await render(tree());

    expect(getByText("You don't have any notifications right now")).toBeTruthy();
  });

  it('hides the empty message while loading and shows the refresh spinner', async () => {
    mockUseQuery.mockReturnValue(queryResult({ nodes: [], loading: true }));

    const { queryByText, getByTestId } = await render(tree());

    expect(queryByText("You don't have any notifications right now")).toBeNull();
    expect(getByTestId('notification-screen').props.refreshControl.props.refreshing).toBe(true);
  });

  it('does not show the refresh spinner while loading off screen', async () => {
    mockIsFocused.mockReturnValue(false);
    mockUseQuery.mockReturnValue(queryResult({ nodes: [], loading: true }));

    const { getByTestId } = await render(tree());

    expect(getByTestId('notification-screen').props.refreshControl.props.refreshing).toBe(false);
  });

  it('renders notifications but leaves out bulletins', async () => {
    mockUseQuery.mockReturnValue(
      queryResult({
        nodes: [
          node('a', { acknowledgedAt: 1 }),
          node('b', { acknowledgedAt: 1, bulletinEnabled: true }),
          node('c', { acknowledgedAt: 1 }),
        ],
      }),
    );

    const { getByText, queryByText } = await render(tree());
    await flushEffects();

    expect(getByText('Title a')).toBeTruthy();
    expect(getByText('Title c')).toBeTruthy();
    expect(queryByText('Title b')).toBeNull();
    expect(queryByText("You don't have any notifications right now")).toBeNull();
    // Everything is already acknowledged, so nothing is sent.
    expect(mockAcknowledge).not.toHaveBeenCalled();
  });

  it('acknowledges unacknowledged notifications then refetches the count and list', async () => {
    mockUseQuery.mockReturnValue(
      queryResult({ nodes: [node('a'), node('b', { acknowledgedAt: 5 }), node('c')] }),
    );

    await render(tree());
    await flushEffects();

    expect(ackCalls()).toEqual(['a', 'c']);
    expect(mockRefetchQueries).toHaveBeenCalledWith({
      include: [UnacknowledgedNotificationCountDocument, StatefulNotificationsDocument],
    });
  });

  it('does not acknowledge while the screen is not focused', async () => {
    mockIsFocused.mockReturnValue(false);
    mockUseQuery.mockReturnValue(queryResult({ nodes: [node('a')] }));

    await render(tree());
    await flushEffects();

    expect(mockAcknowledge).not.toHaveBeenCalled();
  });

  it('does not acknowledge the same set of unacknowledged ids twice', async () => {
    mockUseQuery.mockReturnValue(queryResult({ nodes: [node('a')] }));

    const { rerender } = await render(tree());
    await flushEffects();
    expect(ackCalls()).toEqual(['a']);

    // A fresh nodes array with the same unacknowledged ids reruns the effect.
    mockUseQuery.mockReturnValue(queryResult({ nodes: [node('a')] }));
    await rerender(tree());
    await flushEffects();

    expect(ackCalls()).toEqual(['a']);
  });

  it('skips notifications already acknowledged or still in flight', async () => {
    const pending = deferred();
    mockAcknowledge.mockImplementation(({ variables }) =>
      variables.input.notificationId === 'b' ? pending.promise : Promise.resolve({}),
    );
    mockUseQuery.mockReturnValue(queryResult({ nodes: [node('a'), node('b')] }));

    const { rerender } = await render(tree());
    await flushEffects();
    expect(ackCalls()).toEqual(['a', 'b']);

    // "b" alone is a new key, but it is still in flight, so nothing is sent.
    mockUseQuery.mockReturnValue(queryResult({ nodes: [node('b')] }));
    await rerender(tree());
    await flushEffects();
    expect(ackCalls()).toEqual(['a', 'b']);

    // "a" comes back unacknowledged but was already acknowledged by this screen.
    mockUseQuery.mockReturnValue(queryResult({ nodes: [node('a')] }));
    await rerender(tree());
    await flushEffects();
    expect(ackCalls()).toEqual(['a', 'b']);

    await act(async () => {
      pending.resolve({});
    });
  });

  it('logs an acknowledgement failure', async () => {
    const error = new Error('ack failed');
    mockAcknowledge.mockRejectedValue(error);
    mockUseQuery.mockReturnValue(queryResult({ nodes: [node('a')] }));

    await render(tree());
    await flushEffects();

    expect(consoleError).toHaveBeenCalledWith(error);
    expect(mockRefetchQueries).not.toHaveBeenCalled();
  });

  it('retries a failed notification once the unacknowledged set changes', async () => {
    mockAcknowledge.mockRejectedValueOnce(new Error('ack failed'));
    mockUseQuery.mockReturnValue(queryResult({ nodes: [node('a')] }));

    const { rerender } = await render(tree());
    await flushEffects();

    mockUseQuery.mockReturnValue(queryResult({ nodes: [node('a'), node('b')] }));
    await rerender(tree());
    await flushEffects();

    expect(ackCalls()).toEqual(['a', 'a', 'b']);
  });

  it('ignores a success that lands after the screen unmounts', async () => {
    const pending = deferred();
    mockAcknowledge.mockReturnValue(pending.promise);
    mockUseQuery.mockReturnValue(queryResult({ nodes: [node('a')] }));

    const { unmount } = await render(tree());
    await flushEffects();
    await unmount();

    await act(async () => {
      pending.resolve({});
    });

    expect(mockRefetchQueries).not.toHaveBeenCalled();
  });

  it('ignores a failure that lands after the screen unmounts', async () => {
    const pending = deferred();
    mockAcknowledge.mockReturnValue(pending.promise);
    mockUseQuery.mockReturnValue(queryResult({ nodes: [node('a')] }));

    const { unmount } = await render(tree());
    await flushEffects();
    await unmount();

    await act(async () => {
      pending.reject(new Error('late failure'));
    });

    expect(consoleError).not.toHaveBeenCalled();
  });

  it('fetches the next page from the end cursor when there is one', async () => {
    mockUseQuery.mockReturnValue(
      queryResult({
        nodes: [node('a', { acknowledgedAt: 1 })],
        pageInfo: { hasNextPage: true, endCursor: 'cursor-1' },
      }),
    );

    const { getByTestId } = await render(tree());
    await fireEvent(getByTestId('notification-screen'), 'endReached');

    expect(mockFetchMore).toHaveBeenCalledWith({ variables: { after: 'cursor-1' } });
  });

  it('does not fetch more when there is no next page', async () => {
    mockUseQuery.mockReturnValue(queryResult({ nodes: [node('a', { acknowledgedAt: 1 })] }));

    const { getByTestId } = await render(tree());
    await fireEvent(getByTestId('notification-screen'), 'endReached');

    expect(mockFetchMore).not.toHaveBeenCalled();
  });

  it('does not fetch more when there is no data', async () => {
    mockUseQuery.mockReturnValue(queryResult({ noData: true }));

    const { getByTestId } = await render(tree());
    await fireEvent(getByTestId('notification-screen'), 'endReached');

    expect(mockFetchMore).not.toHaveBeenCalled();
  });

  it('refetches when pulled to refresh', async () => {
    mockUseQuery.mockReturnValue(queryResult({ nodes: [] }));

    const { getByTestId } = await render(tree());
    await act(async () => {
      await getByTestId('notification-screen').props.refreshControl.props.onRefresh();
    });

    expect(mockRefetch).toHaveBeenCalledTimes(1);
  });
});
