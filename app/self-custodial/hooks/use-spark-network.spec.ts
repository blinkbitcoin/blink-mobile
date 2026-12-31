import { Network } from '@breeztech/breez-sdk-spark-react-native';
import { renderHook } from '@testing-library/react-native';

const mockUseAppConfig = jest.fn();

jest.mock('@app/hooks/use-app-config', () => ({
  useAppConfig: () => mockUseAppConfig(),
}));

import { useSparkNetwork } from '@app/self-custodial/hooks/use-spark-network';

const renderForInstance = async (id: string): Promise<Network> => {
  mockUseAppConfig.mockReturnValue({ appConfig: { blinkInstance: { id } } });
  return (await renderHook(() => useSparkNetwork())).result.current;
};

describe('useSparkNetwork', () => {
  it('uses mainnet for the Main instance', async () => {
    expect(await renderForInstance('Main')).toBe(Network.Mainnet);
  });

  it('uses regtest for the Staging instance', async () => {
    expect(await renderForInstance('Staging')).toBe(Network.Regtest);
  });

  it('uses regtest for the Local instance', async () => {
    expect(await renderForInstance('Local')).toBe(Network.Regtest);
  });

  it('uses regtest for a Custom instance', async () => {
    expect(await renderForInstance('Custom')).toBe(Network.Regtest);
  });
});
