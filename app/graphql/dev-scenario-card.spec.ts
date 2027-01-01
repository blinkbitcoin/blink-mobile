import type { ApolloLink } from '@apollo/client';
import { firstValueFrom, type Observable } from 'rxjs';
import { handleCardScenario } from './dev-scenario-card';

const answerTo = (scenario: string, operationName: string): Promise<ApolloLink.Result> =>
  firstValueFrom(
    handleCardScenario(scenario, { operationName } as never) as Observable<ApolloLink.Result>,
  );

describe('dev-scenario-card', () => {
  it('returns null for non-card scenarios', () => {
    expect(
      handleCardScenario('send:outcome:success', { operationName: 'Other' } as never),
    ).toBeNull();
  });

  it('refuses the card application of an account that has none, and finds none afterwards', async () => {
    await expect(answerTo('card:no-application', 'cardConsumerApplicationCreate')).resolves.toEqual(
      { errors: [{ message: 'Failed to create card application' }] },
    );
    await expect(answerTo('card:no-application', 'cardApplicationStatus')).resolves.toMatchObject({
      data: { me: { defaultAccount: { cardConsumerApplications: [] } } },
    });
  });

  it.each([
    ['card:physical', 'PHYSICAL'],
    ['card:physical:address-filled', 'PHYSICAL'],
    ['card:active', 'VIRTUAL'],
  ])('under %s the card is %s', async (scenario, cardType) => {
    await expect(answerTo(scenario, 'card')).resolves.toMatchObject({
      data: { me: { defaultAccount: { cards: [{ cardType }] } } },
    });
  });

  it('takes the card application in every other card scenario', async () => {
    await expect(answerTo('card:active', 'cardConsumerApplicationCreate')).resolves.toMatchObject({
      data: { cardConsumerApplicationCreate: { id: 'fixture-app-1' } },
    });
  });
});
