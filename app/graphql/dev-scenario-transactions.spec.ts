import { buildFixtureNormalizedTransactions } from './dev-scenario-transactions';

describe('dev-scenario-transactions', () => {
  it('builds fixture normalized transactions', () => {
    expect(buildFixtureNormalizedTransactions().length).toBeGreaterThan(0);
  });
});
