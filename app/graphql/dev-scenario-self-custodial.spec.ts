import { parseSelfCustodialScenario } from './dev-scenario-self-custodial';

describe('dev-scenario-self-custodial', () => {
  it('parses funded self-custodial scenario keys', () => {
    expect(parseSelfCustodialScenario('sc:fund:50000')?.btcSats).toBe(50000);
    expect(parseSelfCustodialScenario(null)).toBeNull();
  });
});
