import { setDevScenario } from '@app/config/dev-scenario';
import { useShippingAddressDraft } from '@app/screens/card-screen/hooks/use-shipping-address-draft';
import type { ShippingAddress } from '@app/screens/card-screen/types';
import { act, renderHook } from '@testing-library/react-native';

jest.mock('@app/utils/address-metadata', () => ({
  getRegionsByCountry: (countryCode: string) => [
    { value: `${countryCode}-FIRST`, label: 'First region' },
  ],
}));

type DeviceLocation = {
  countryCode: string | undefined;
  loading: boolean;
  detectionFailed?: boolean;
};

const mockDeviceLocation = jest.fn<DeviceLocation, []>(() => ({
  countryCode: 'US',
  loading: false,
}));

jest.mock('@app/hooks/use-device-location', () => ({
  __esModule: true,
  default: () => mockDeviceLocation(),
}));

const cardholderAddress: ShippingAddress = {
  firstName: 'Satoshi',
  lastName: 'Nakamoto',
  line1: '123 Main Street',
  line2: 'Apt 4B',
  city: 'New York',
  region: 'NY',
  postalCode: '10001',
  countryCode: 'US',
};

/** The member is invited to send the card somewhere other than home (D42), so a new
 *  address never starts as the one on file: only the cardholder's name carries over. */
describe('useShippingAddressDraft', () => {
  beforeEach(() => {
    mockDeviceLocation.mockReturnValue({ countryCode: 'US', loading: false });
  });

  it("starts with the cardholder's name and an empty address", async () => {
    const { result } = await renderHook(() => useShippingAddressDraft(cardholderAddress));

    expect(result.current[0]).toEqual({
      firstName: 'Satoshi',
      lastName: 'Nakamoto',
      line1: '',
      line2: '',
      city: '',
      region: 'US-FIRST',
      postalCode: '',
      countryCode: 'US',
    });
  });

  describe('under a card scenario of a debug build', () => {
    afterEach(() => setDevScenario(null));

    it('starts empty for a physical card, as it does for a member', async () => {
      setDevScenario('card:physical');

      const { result } = await renderHook(() => useShippingAddressDraft(cardholderAddress));

      expect(result.current[0]).toMatchObject({ line1: '', city: '', postalCode: '' });
    });

    it.each(['card:active', 'card:physical:address-filled'])(
      'starts as the address on file under %s, whose stories enter none',
      async (scenario) => {
        setDevScenario(scenario);

        const { result } = await renderHook(() => useShippingAddressDraft(cardholderAddress));

        expect(result.current[0]).toMatchObject({
          line1: '123 Main Street',
          city: 'New York',
          region: 'NY',
          postalCode: '10001',
          countryCode: 'US',
        });
      },
    );
  });

  it('starts without a name when there is no cardholder yet', async () => {
    const { result } = await renderHook(() => useShippingAddressDraft(null));

    expect(result.current[0].firstName).toBe('');
    expect(result.current[0].lastName).toBe('');
  });

  it("takes the cardholder's name once it arrives", async () => {
    const { result, rerender } = await renderHook(
      ({ cardholder }: { cardholder: ShippingAddress | null }) =>
        useShippingAddressDraft(cardholder),
      { initialProps: { cardholder: null as ShippingAddress | null } },
    );

    await rerender({ cardholder: cardholderAddress });

    expect(result.current[0].firstName).toBe('Satoshi');
    expect(result.current[0].line1).toBe('');
  });

  it('fills only the name fields still empty when the cardholder arrives', async () => {
    const { result, rerender } = await renderHook(
      ({ cardholder }: { cardholder: ShippingAddress | null }) =>
        useShippingAddressDraft(cardholder),
      { initialProps: { cardholder: null as ShippingAddress | null } },
    );

    await act(() => {
      result.current[1]({ ...result.current[0], firstName: 'Hal' });
    });
    await rerender({ cardholder: cardholderAddress });

    expect(result.current[0].firstName).toBe('Hal');
    expect(result.current[0].lastName).toBe('Nakamoto');
  });

  it('keeps the name the member typed when the cardholder changes later', async () => {
    const { result, rerender } = await renderHook(
      ({ cardholder }: { cardholder: ShippingAddress | null }) =>
        useShippingAddressDraft(cardholder),
      { initialProps: { cardholder: cardholderAddress as ShippingAddress | null } },
    );

    await act(() => {
      result.current[1]({ ...result.current[0], firstName: 'Hal' });
    });
    await rerender({ cardholder: { ...cardholderAddress, firstName: 'Different' } });

    expect(result.current[0].firstName).toBe('Hal');
  });

  it('defaults to the country the device is in, with its first region', async () => {
    mockDeviceLocation.mockReturnValue({ countryCode: 'AR', loading: false });

    const { result } = await renderHook(() => useShippingAddressDraft(cardholderAddress));

    expect(result.current[0].countryCode).toBe('AR');
    expect(result.current[0].region).toBe('AR-FIRST');
    expect(result.current[0].firstName).toBe('Satoshi');
  });

  /** The location hook answers its default country, El Salvador, when it can't detect
   *  one. That is no detection, so the draft stays on its own fallback. */
  it('keeps the fallback country and region when the device location fails', async () => {
    mockDeviceLocation.mockReturnValue({
      countryCode: 'SV',
      loading: false,
      detectionFailed: true,
    });

    const { result } = await renderHook(() => useShippingAddressDraft(cardholderAddress));

    expect(result.current[0].countryCode).toBe('US');
    expect(result.current[0].region).toBe('US-FIRST');
  });

  it('takes El Salvador when the device is detected there', async () => {
    mockDeviceLocation.mockReturnValue({
      countryCode: 'SV',
      loading: false,
      detectionFailed: false,
    });

    const { result } = await renderHook(() => useShippingAddressDraft(cardholderAddress));

    expect(result.current[0].countryCode).toBe('SV');
    expect(result.current[0].region).toBe('SV-FIRST');
  });

  it('waits for the detection to finish before it takes a country', async () => {
    mockDeviceLocation.mockReturnValue({ countryCode: 'AR', loading: true });

    const { result } = await renderHook(() => useShippingAddressDraft(cardholderAddress));

    expect(result.current[0].countryCode).toBe('US');
  });

  it("takes the device's country once a detection succeeds after one that failed", async () => {
    mockDeviceLocation.mockReturnValue({
      countryCode: 'SV',
      loading: false,
      detectionFailed: true,
    });
    const { result, rerender } = await renderHook(() => useShippingAddressDraft(cardholderAddress));

    mockDeviceLocation.mockReturnValue({
      countryCode: 'AR',
      loading: false,
      detectionFailed: false,
    });
    await rerender({});

    expect(result.current[0].countryCode).toBe('AR');
    expect(result.current[0].region).toBe('AR-FIRST');
  });

  it("applies the device's country only once", async () => {
    mockDeviceLocation.mockReturnValue({ countryCode: 'AR', loading: false });
    const { result, rerender } = await renderHook(() => useShippingAddressDraft(cardholderAddress));

    await act(() => {
      result.current[1]({ ...result.current[0], countryCode: 'SV', region: 'SS' });
    });
    mockDeviceLocation.mockReturnValue({ countryCode: 'BR', loading: false });
    await rerender({});

    expect(result.current[0].countryCode).toBe('SV');
  });

  it('keeps the country and region the member chose when the device location arrives late', async () => {
    mockDeviceLocation.mockReturnValue({ countryCode: undefined, loading: true });
    const { result, rerender } = await renderHook(() => useShippingAddressDraft(cardholderAddress));

    await act(() => {
      result.current[1]({ ...result.current[0], countryCode: 'SV', region: 'SS' });
    });
    mockDeviceLocation.mockReturnValue({ countryCode: 'AR', loading: false });
    await rerender({});

    expect(result.current[0].countryCode).toBe('SV');
    expect(result.current[0].region).toBe('SS');
  });

  it('keeps the country of an address the member started when the device location arrives late', async () => {
    mockDeviceLocation.mockReturnValue({ countryCode: undefined, loading: true });
    const { result, rerender } = await renderHook(() => useShippingAddressDraft(cardholderAddress));

    await act(() => {
      result.current[1]({ ...result.current[0], city: 'New York', postalCode: '10001' });
    });
    mockDeviceLocation.mockReturnValue({ countryCode: 'AR', loading: false });
    await rerender({});

    expect(result.current[0]).toMatchObject({
      city: 'New York',
      postalCode: '10001',
      countryCode: 'US',
      region: 'US-FIRST',
    });
  });
});
