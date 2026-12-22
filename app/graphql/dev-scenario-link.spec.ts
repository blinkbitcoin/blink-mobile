import { ApolloClient, ApolloLink, gql, InMemoryCache } from '@apollo/client';
import { setDevScenario } from '@app/config/dev-scenario';
import { firstValueFrom, of, throwError } from 'rxjs';
import { devScenarioLinksFor, isDevScenarioAvailable } from './dev-scenario-link';
import { CardDocument } from './generated';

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
});
