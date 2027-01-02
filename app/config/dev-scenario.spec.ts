import { getDevScenario, setDevScenario } from './dev-scenario';

describe('dev-scenario', () => {
  afterEach(() => {
    setDevScenario(null);
  });

  it('stores and clears the active dev scenario', () => {
    expect(getDevScenario()).toBeNull();
    setDevScenario('send:outcome:success');
    expect(getDevScenario()).toBe('send:outcome:success');
  });
});
