import { useLnurlServer } from '@app/self-custodial/hooks/use-lnurl-server';
import { Network } from '@breeztech/breez-sdk-spark-react-native';
import { renderHook } from '@testing-library/react-native';

let mockNetwork = Network.Mainnet;
jest.mock('@app/self-custodial/hooks/use-spark-network', () => ({
  useSparkNetwork: () => mockNetwork,
}));

let mockLnurlOutage = 'none';
jest.mock('@app/config/simulated-outage', () => ({
  useSimulatedOutage: () => ({ graphql: 'none', lnurlServer: mockLnurlOutage }),
  simulatedOutageHost: (mode: string) => (mode === 'refused' ? '127.0.0.1:9' : null),
}));

jest.mock('@app/self-custodial/config', () => ({
  resolveLnurlServer: (network: string, outageHost: string | null) =>
    outageHost
      ? { serverUrl: `http://${outageHost}`, domain: outageHost }
      : { serverUrl: `https://lnurl-${network}`, domain: `lnurl-${network}` },
}));

describe('useLnurlServer', () => {
  beforeEach(() => {
    mockNetwork = Network.Mainnet;
    mockLnurlOutage = 'none';
  });

  it("resolves the network's own server when no outage is simulated", async () => {
    const { result } = await renderHook(() => useLnurlServer());

    expect(result.current).toEqual({
      serverUrl: `https://lnurl-${Network.Mainnet}`,
      domain: `lnurl-${Network.Mainnet}`,
    });
  });

  it('dials the outage host instead while the developer switch is on', async () => {
    mockLnurlOutage = 'refused';

    const { result } = await renderHook(() => useLnurlServer());

    expect(result.current).toEqual({ serverUrl: 'http://127.0.0.1:9', domain: '127.0.0.1:9' });
  });

  it('keeps the same object while nothing it depends on changes', async () => {
    const { result, rerender } = await renderHook(() => useLnurlServer());
    const first = result.current;

    await rerender({});

    expect(result.current).toBe(first);
  });

  it('follows a change of network', async () => {
    const { result, rerender } = await renderHook(() => useLnurlServer());

    mockNetwork = Network.Regtest;
    await rerender({});

    expect(result.current.domain).toBe(`lnurl-${Network.Regtest}`);
  });
});
