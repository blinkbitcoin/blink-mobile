import { devScenarioLinksFor, isDevScenarioAvailable } from './dev-scenario-link';

describe('dev-scenario-link', () => {
  it('enables dev scenario links only on Local/Staging', () => {
    expect(isDevScenarioAvailable('Local')).toBe(true);
    expect(isDevScenarioAvailable('Main')).toBe(false);
    expect(devScenarioLinksFor('Local')).toHaveLength(1);
    expect(devScenarioLinksFor('Main')).toHaveLength(0);
  });
});
