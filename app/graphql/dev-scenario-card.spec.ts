import { firstValueFrom } from 'rxjs';

import { handleCardScenario } from './dev-scenario-card';

type ControlsAnswer = {
  data: {
    me: {
      defaultAccount: {
        cards: {
          spendingControls: {
            windows: { category: string; period: string; limitCents: number | null }[];
          };
        }[];
      };
    };
  };
};

const answerTo = (scenario: string, operationName: string) => {
  const answer = handleCardScenario(scenario, { operationName, variables: {} } as never);
  if (!answer) throw new Error(`${scenario} does not answer ${operationName}`);
  return firstValueFrom(answer);
};

const limitsOf = async (scenario: string) => {
  const answer = (await answerTo(scenario, 'cardSpendingControls')) as ControlsAnswer;
  const [card] = answer.data.me.defaultAccount.cards;
  return card.spendingControls.windows.map(
    ({ category, period, limitCents }) => `${category} ${period} ${limitCents}`,
  );
};

describe('dev-scenario-card', () => {
  it('returns null for non-card scenarios', () => {
    expect(
      handleCardScenario('send:outcome:success', { operationName: 'Other' } as never),
    ).toBeNull();
  });

  it("answers the card's spending controls with every window, set or not", async () => {
    expect(await limitsOf('card:active')).toEqual([
      'SPENDING DAILY 100000',
      'SPENDING MONTHLY 500000',
      'ATM DAILY 20000',
      'ATM MONTHLY null',
    ]);
  });

  it('answers a card with no limits set with only the daily spending limit', async () => {
    expect(await limitsOf('card:no-limits')).toEqual([
      'SPENDING DAILY 100000',
      'SPENDING MONTHLY null',
      'ATM DAILY null',
      'ATM MONTHLY null',
    ]);
  });

  it.each(['cardSpendingLimitSet', 'cardSpendingLimitRemove'])(
    'refuses %s when updating the limit fails',
    async (operationName) => {
      expect(await answerTo('card:limit-error', operationName)).toEqual({
        errors: [{ message: 'Failed to update limit' }],
      });
    },
  );
});
