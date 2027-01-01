import { ApolloClient, ApolloLink, gql, InMemoryCache } from '@apollo/client';
import { setDevScenario } from '@app/config/dev-scenario';
import { firstValueFrom, of, throwError } from 'rxjs';
import { devScenarioLinksFor, isDevScenarioAvailable } from './dev-scenario-link';
import {
  CardDocument,
  OnChainAddressCreateDocument,
  OnChainAddressCurrentDocument,
  UserLogoutDocument,
} from './generated';

const ME = gql`
  query testMe {
    me {
      id
      phone
    }
  }
`;

const REAL_ME = {
  __typename: 'User',
  id: 'real-user',
  phone: '+16505554328',
  defaultAccount: { __typename: 'ConsumerAccount', id: 'real-account' },
};

const clientWith = (backend: ApolloLink): ApolloClient =>
  new ApolloClient({
    cache: new InMemoryCache({ possibleTypes: { Account: ['ConsumerAccount'] } }),
    link: ApolloLink.from([...devScenarioLinksFor('Local'), backend]),
  });

const BACKEND_ANSWER = { data: { answered: true } };

const answerFor = (operationName: string) => {
  const [scenarioLink] = devScenarioLinksFor('Local');
  const backend = new ApolloLink(() => of(BACKEND_ANSWER));
  const client = new ApolloClient({ cache: new InMemoryCache(), link: ApolloLink.empty() });
  return firstValueFrom(
    ApolloLink.execute(
      ApolloLink.from([scenarioLink, backend]),
      { query: gql(`query ${operationName} { answered }`) },
      { client },
    ),
  );
};

describe('dev-scenario-link', () => {
  afterEach(() => {
    setDevScenario(null);
  });

  it('enables dev scenario links only on Local/Staging', () => {
    expect(isDevScenarioAvailable('Local')).toBe(true);
    expect(isDevScenarioAvailable('Main')).toBe(false);
    expect(devScenarioLinksFor('Local')).toHaveLength(1);
    expect(devScenarioLinksFor('Main')).toHaveLength(0);
  });

  it.each(['accountDefaultWallet', 'usernameAvailable'])(
    'leaves the username lookup %s unanswered in the outage scenario',
    async (operationName) => {
      setDevScenario('send:username-outage');

      await expect(answerFor(operationName)).rejects.toThrow('Network request failed');
    },
  );

  it('answers everything else in the username outage scenario', async () => {
    setDevScenario('send:username-outage');

    await expect(answerFor('me')).resolves.toEqual(BACKEND_ANSWER);
  });

  it('answers for the logged-in user, so a later query about them leaves the card in place', async () => {
    const client = clientWith(new ApolloLink(() => of({ data: { me: REAL_ME } })));
    setDevScenario('card:active');

    const { data } = await client.query({ query: CardDocument, fetchPolicy: 'network-only' });
    expect(data).toMatchObject({
      me: { id: 'real-user', defaultAccount: { id: 'real-account' } },
    });

    await client.query({ query: ME, fetchPolicy: 'network-only' });

    expect(client.readQuery({ query: CardDocument })).toMatchObject({
      me: { defaultAccount: { cards: [{ lastFour: '4242' }] } },
    });
  });

  it.each([
    ['nobody is logged in', () => of({ data: { me: null } })],
    ['the backend does not answer', () => throwError(() => new Error('offline'))],
  ])('keeps the made-up user when %s', async (_, answer) => {
    const client = clientWith(new ApolloLink(answer));
    setDevScenario('card:active');

    const { data } = await client.query({ query: CardDocument, fetchPolicy: 'network-only' });

    expect(data).toMatchObject({ me: { id: 'fixture-user-1' } });
  });

  /** Whether the backend was asked: a held request never is, and never settles. */
  const reachesBackend = async (scenario: string, mutation: typeof CardDocument) => {
    const backend = jest.fn(() => of({ data: {} }));
    const client = clientWith(new ApolloLink(backend));
    setDevScenario(scenario);
    client
      .mutate({ mutation, variables: { input: { walletId: 'wallet' } }, fetchPolicy: 'no-cache' })
      .catch(() => {});
    await new Promise((resolve) => setTimeout(resolve, 0));
    return backend.mock.calls.length > 0;
  };

  it('holds both the load and the creation of a receive address while loading it stays pending', async () => {
    expect(await reachesBackend('receive:address-pending', OnChainAddressCurrentDocument)).toBe(
      false,
    );
    expect(await reachesBackend('receive:address-pending', OnChainAddressCreateDocument)).toBe(
      false,
    );
  });

  it.each([
    ['onboarding:email-login-ok', 'fixture-email-auth-token'],
    ['onboarding:phone-2fa', 'dev-totp-token'],
  ])(
    'under %s sends a request without the made-up login token %s, and leaves a real one',
    async (scenario, token) => {
      const sent: string[] = [];
      const backend = new ApolloLink((operation) => {
        sent.push(operation.getContext().headers.authorization);
        return of({ data: { me: null } });
      });
      const client = clientWith(backend);
      setDevScenario(scenario);
      const queryAs = (authorization: string) =>
        client.query({
          query: ME,
          fetchPolicy: 'no-cache',
          context: { headers: { authorization } },
        });

      await queryAs(`Bearer ${token}`);
      await queryAs('Bearer a-token-the-backend-issued');

      expect(sent).toEqual(['', 'Bearer a-token-the-backend-issued']);
    },
  );

  it('answers a logout itself while the saved profiles are made up, so the one session they share stays', async () => {
    const backend = jest.fn(() => of({ data: {} }));
    const client = clientWith(new ApolloLink(backend));
    setDevScenario('account:profiles-multi');

    const { data } = await client.mutate({
      mutation: UserLogoutDocument,
      variables: { input: { deviceToken: 'device' } },
      fetchPolicy: 'no-cache',
    });

    expect(data).toEqual({ userLogout: { __typename: 'SuccessPayload', success: true } });
    expect(backend).not.toHaveBeenCalled();
  });
});
