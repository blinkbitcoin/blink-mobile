import { ApolloClient, ApolloLink, InMemoryCache } from '@apollo/client';
import { ApolloProvider } from '@apollo/client/react';
import { HomeAuthedDocument } from '@app/graphql/generated';
import { MessagingContainer } from '@app/graphql/messaging';
import { render } from '@testing-library/react-native';

const mockUnsubscribe = jest.fn();
const mockOnMessage = jest.fn();

jest.mock('@react-native-firebase/messaging', () =>
  jest.requireActual('@mocks/firebase-modular').fromNamespaced('getMessaging', () => ({
    onMessage: (handler: unknown) => mockOnMessage(handler),
  })),
);

const newClient = () => {
  const client = new ApolloClient({
    cache: new InMemoryCache(),
    link: ApolloLink.empty(),
  });
  jest
    .spyOn(client, 'refetchQueries')
    .mockReturnValue([] as unknown as ReturnType<ApolloClient['refetchQueries']>);
  return client;
};

const renderWith = async (client: ApolloClient) =>
  render(
    <ApolloProvider client={client}>
      <MessagingContainer />
    </ApolloProvider>,
  );

const lastMessageHandler = (): ((message: unknown) => Promise<void>) =>
  mockOnMessage.mock.calls[mockOnMessage.mock.calls.length - 1][0];

beforeEach(() => {
  jest.clearAllMocks();
  mockOnMessage.mockReturnValue(mockUnsubscribe);
});

describe('MessagingContainer', () => {
  it('renders nothing and subscribes to foreground messages once', async () => {
    const view = await renderWith(newClient());

    expect(view.toJSON()).toBeNull();
    expect(mockOnMessage).toHaveBeenCalledTimes(1);
  });

  it('refetches the home screen query when a message arrives', async () => {
    const client = newClient();
    await renderWith(client);

    await lastMessageHandler()({ data: {} });

    expect(client.refetchQueries).toHaveBeenCalledWith({ include: [HomeAuthedDocument] });
  });

  it('unsubscribes on unmount', async () => {
    const view = await renderWith(newClient());
    expect(mockUnsubscribe).not.toHaveBeenCalled();

    await view.unmount();

    expect(mockUnsubscribe).toHaveBeenCalledTimes(1);
  });

  it('resubscribes against the new client when the client changes', async () => {
    const first = newClient();
    const second = newClient();
    const view = await renderWith(first);

    await view.rerender(
      <ApolloProvider client={second}>
        <MessagingContainer />
      </ApolloProvider>,
    );

    expect(mockUnsubscribe).toHaveBeenCalledTimes(1);
    expect(mockOnMessage).toHaveBeenCalledTimes(2);

    await lastMessageHandler()({});
    expect(second.refetchQueries).toHaveBeenCalledTimes(1);
    expect(first.refetchQueries).not.toHaveBeenCalled();
  });
});
