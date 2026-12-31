import { ApolloClient, ApolloLink, gql, InMemoryCache } from '@apollo/client';
import { setDevScenario } from '@app/config/dev-scenario';
import { firstValueFrom, of } from 'rxjs';
import { devScenarioLinksFor, isDevScenarioAvailable } from './dev-scenario-link';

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
});
