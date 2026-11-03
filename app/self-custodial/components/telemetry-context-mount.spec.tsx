import { TelemetryContextMount } from '@app/self-custodial/components/telemetry-context-mount';
import type { PersistentState } from '@app/store/persistent-state/state-migrations';
import { AccountMode } from '@app/types/account';
import { Network } from '@breeztech/breez-sdk-spark-react-native';
import { render } from '@testing-library/react-native';

const mockSetMeasurementContext = jest.fn();
jest.mock('@app/self-custodial/measurement', () => ({
  setMeasurementContext: (...args: unknown[]) => mockSetMeasurementContext(...args),
}));

const mockCollectionGate = jest.fn();
jest.mock('@app/self-custodial/hooks/use-analytics-collection-gate', () => ({
  useAnalyticsCollectionGate: () => mockCollectionGate(),
}));

let mockAccountMode: AccountMode | null = AccountMode.Enhanced;
jest.mock('@app/self-custodial/hooks/use-self-custodial-account-mode', () => ({
  useSelfCustodialAccountMode: () => ({ accountMode: mockAccountMode }),
}));

let mockNetwork = Network.Mainnet;
jest.mock('@app/self-custodial/hooks/use-spark-network', () => ({
  useSparkNetwork: () => mockNetwork,
}));

const selfCustodialState: PersistentState = {
  schemaVersion: 23,
  blinkInstance: { id: 'Main' },
  blinkAuthToken: '',
  activeAccountId: 'sc-1',
};

let mockPersistentState: PersistentState | undefined = selfCustodialState;
jest.mock('@app/store/persistent-state', () => ({
  usePersistentStateContext: () => ({ persistentState: mockPersistentState }),
}));

describe('TelemetryContextMount', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockAccountMode = AccountMode.Enhanced;
    mockNetwork = Network.Mainnet;
    mockPersistentState = selfCustodialState;
  });

  it('hands the measurement gate the active account, its mode and its network', async () => {
    await render(<TelemetryContextMount />);

    expect(mockSetMeasurementContext).toHaveBeenCalledWith({
      accountId: 'sc-1',
      mode: AccountMode.Enhanced,
      network: 'mainnet',
    });
    expect(mockCollectionGate).toHaveBeenCalled();
  });

  it('names no account while the persisted state has not loaded', async () => {
    mockPersistentState = undefined;
    mockAccountMode = null;
    mockNetwork = Network.Regtest;

    await render(<TelemetryContextMount />);

    expect(mockSetMeasurementContext).toHaveBeenCalledWith({
      accountId: null,
      mode: null,
      network: 'regtest',
    });
  });

  it('follows an account switch, and renders nothing', async () => {
    const { rerender, toJSON } = await render(<TelemetryContextMount />);
    expect(toJSON()).toBeNull();

    mockAccountMode = AccountMode.Anon;
    await rerender(<TelemetryContextMount />);

    expect(mockSetMeasurementContext).toHaveBeenLastCalledWith(
      expect.objectContaining({ mode: AccountMode.Anon }),
    );
    expect(mockSetMeasurementContext).toHaveBeenCalledTimes(2);
  });
});
