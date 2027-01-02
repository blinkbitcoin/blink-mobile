import { handleCardScenario } from './dev-scenario-card';

describe('dev-scenario-card', () => {
  it('returns null for non-card scenarios', () => {
    expect(
      handleCardScenario('send:outcome:success', { operationName: 'Other' } as never),
    ).toBeNull();
  });
});
