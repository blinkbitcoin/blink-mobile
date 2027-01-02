import { TelemetryContextMount } from '@app/self-custodial/components/telemetry-context-mount';
import type { PersistentState } from '@app/store/persistent-state/state-migrations';
import { AccountMode } from '@app/types/account';
import { type FiatRate, RateFreshness } from '@app/types/price';
import { Network } from '@breeztech/breez-sdk-spark-react-native';
import { render } from '@testing-library/react-native';

const mockSetBandingPrice = jest.fn();
const mockSetMeasurementContext = jest.fn();
jest.mock('@app/self-custodial/measurement', () => ({
  setMeasurementContext: (...args: unknown[]) => mockSetMeasurementContext(...args),
  setBandingPrice: (...args: unknown[]) => mockSetBandingPrice(...args),
}));

const mockRates: { current: FiatRate[] } = { current: [] };
const mockFreshness: { current: RateFreshness } = { current: RateFreshness.Fresh };
jest.mock('@app/self-custodial/providers/fiat-rates', () => ({
  useFiatRates: () => ({ rates: mockRates.current, freshness: mockFreshness.current }),
}));

const mockNetwork = { current: Network.Regtest };
jest.mock('@app/self-custodial/hooks/use-spark-network', () => ({
  useSparkNetwork: () => mockNetwork.current,
}));

const mockTokenIdentifier = jest.fn((_network: Network): string | null => 'btkn1usdb');
jest.mock('@app/self-custodial/config', () => ({
  networkLabelFor: (network: Network) =>
    jest.requireActual('@app/self-custodial/config').networkLabelFor(network),
  sparkTokenIdentifierFor: (network: Network) => mockTokenIdentifier(network),
}));

const mockCollectionGate = jest.fn();
jest.mock('@app/self-custodial/hooks/use-analytics-collection-gate', () => ({
  useAnalyticsCollectionGate: () => mockCollectionGate(),
}));
let mockAccountMode: AccountMode | null = null;
jest.mock('@app/self-custodial/hooks/use-self-custodial-account-mode', () => ({
  useSelfCustodialAccountMode: () => ({ accountMode: mockAccountMode }),
}));
const selfCustodialState: PersistentState = {
  schemaVersion: 24,
  blinkInstance: { id: 'Main' },
  blinkAuthToken: '',
  activeAccountId: 'sc-1',
};

let mockPersistentState: PersistentState | undefined;
jest.mock('@app/store/persistent-state', () => ({
  usePersistentStateContext: () => ({ persistentState: mockPersistentState }),
}));

describe('TelemetryContextMount', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockAccountMode = AccountMode.Enhanced;
    mockNetwork.current = Network.Mainnet;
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
    mockNetwork.current = Network.Regtest;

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

describe('TelemetryContextMount banding price', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockRates.current = [];
    mockFreshness.current = RateFreshness.Fresh;
    mockNetwork.current = Network.Regtest;
    mockAccountMode = null;
    mockPersistentState = undefined;
  });

  it('still hands over a stale price, which the app still shows', async () => {
    mockRates.current = [{ coin: 'USD', value: 100_000 }];
    mockFreshness.current = RateFreshness.Stale;

    await render(<TelemetryContextMount />);

    expect(mockSetBandingPrice).toHaveBeenLastCalledWith({
      usdPerBtc: 100_000,
      usdTokenIdentifier: 'btkn1usdb',
    });
  });

  it('hands over no price once the stored feed has expired, so an offline dollar payment goes out unbanded', async () => {
    mockRates.current = [{ coin: 'USD', value: 100_000 }];
    mockFreshness.current = RateFreshness.Expired;

    await render(<TelemetryContextMount />);

    expect(mockSetBandingPrice).toHaveBeenLastCalledWith({
      usdPerBtc: undefined,
      usdTokenIdentifier: 'btkn1usdb',
    });
  });

  it('starts banding again when a fresh feed replaces the expired one', async () => {
    mockRates.current = [{ coin: 'USD', value: 100_000 }];
    mockFreshness.current = RateFreshness.Expired;
    const { rerender } = await render(<TelemetryContextMount />);

    mockRates.current = [{ coin: 'USD', value: 101_000 }];
    mockFreshness.current = RateFreshness.Fresh;
    await rerender(<TelemetryContextMount />);

    expect(mockSetBandingPrice).toHaveBeenLastCalledWith({
      usdPerBtc: 101_000,
      usdTokenIdentifier: 'btkn1usdb',
    });
  });

  it('hands the gate the USD price and the dollar token', async () => {
    mockRates.current = [
      { coin: 'EUR', value: 90_000 },
      { coin: 'USD', value: 100_000 },
    ];

    await render(<TelemetryContextMount />);

    expect(mockSetBandingPrice).toHaveBeenLastCalledWith({
      usdPerBtc: 100_000,
      usdTokenIdentifier: 'btkn1usdb',
    });
  });

  it('hands over no price while the feed has none', async () => {
    await render(<TelemetryContextMount />);

    expect(mockSetBandingPrice).toHaveBeenLastCalledWith({
      usdPerBtc: undefined,
      usdTokenIdentifier: 'btkn1usdb',
    });
  });

  it('follows the feed when a price arrives', async () => {
    const view = await render(<TelemetryContextMount />);
    mockRates.current = [{ coin: 'USD', value: 120_000 }];

    await view.rerender(<TelemetryContextMount />);

    expect(mockSetBandingPrice).toHaveBeenLastCalledWith({
      usdPerBtc: 120_000,
      usdTokenIdentifier: 'btkn1usdb',
    });
  });

  it('leaves dollar payments unbanded when the build has no token, rather than throwing', async () => {
    mockNetwork.current = Network.Mainnet;
    mockTokenIdentifier.mockImplementationOnce(() => {
      throw new Error('SPARK_TOKEN_IDENTIFIER is not configured for this build');
    });

    await render(<TelemetryContextMount />);

    expect(mockTokenIdentifier).toHaveBeenCalledWith(Network.Mainnet);
    expect(mockSetBandingPrice).toHaveBeenLastCalledWith({
      usdPerBtc: undefined,
      usdTokenIdentifier: null,
    });
  });
});
