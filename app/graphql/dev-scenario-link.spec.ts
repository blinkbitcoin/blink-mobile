import { ApolloLink, execute, gql } from '@apollo/client';
import { setDevScenario } from '@app/config/dev-scenario';
import { Observable } from 'rxjs';

import { linkContext } from '../../__tests__/helpers/apollo-link';
import { devScenarioLinksFor, isDevScenarioAvailable } from './dev-scenario-link';

jest.mock('@app/utils/storage', () => ({
  loadJson: jest.fn(),
  saveJson: jest.fn(() => Promise.resolve()),
}));

/** Runs a mutation through the scenario link to a backend that answers it, and reports
 *  whether the backend was reached and whether the app got an answer. */
const run = (operationName: string) => {
  const [link] = devScenarioLinksFor('Local');
  const reached = jest.fn();
  const answered = jest.fn();
  const backend = new ApolloLink(
    () =>
      new Observable<ApolloLink.Result>((observer) => {
        reached();
        observer.next({ data: {} });
        observer.complete();
      }),
  );
  const subscription = execute(
    ApolloLink.from([link, backend]),
    { query: gql(`mutation ${operationName} { __typename }`) },
    linkContext,
  ).subscribe({ next: answered, error: answered });
  return { reached, answered, subscription };
};

describe('dev-scenario-link', () => {
  afterEach(() => setDevScenario(null));

  it('enables dev scenario links only on Local/Staging', () => {
    expect(isDevScenarioAvailable('Local')).toBe(true);
    expect(isDevScenarioAvailable('Main')).toBe(false);
    expect(devScenarioLinksFor('Local')).toHaveLength(1);
    expect(devScenarioLinksFor('Main')).toHaveLength(0);
  });

  it.each(['onChainAddressCreate', 'onChainAddressCurrent'])(
    'holds %s unanswered while the receive address stays pending',
    (operationName) => {
      setDevScenario('receive:address-pending');

      const { reached, answered, subscription } = run(operationName);

      expect(reached).not.toHaveBeenCalled();
      expect(answered).not.toHaveBeenCalled();
      subscription.unsubscribe();
    },
  );
});
