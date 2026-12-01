import {
  Step,
  useOrderCardFlow,
} from '@app/screens/card-screen/order-card-screens/hooks/use-order-card-flow';
import type { ShippingAddress } from '@app/screens/card-screen/types';
import { act, renderHook } from '@testing-library/react-native';

jest.mock('@app/utils/address-metadata', () => ({
  getRegionsByCountry: () => [{ value: 'AL', label: 'Alabama' }],
}));

const mockDeviceLocation = jest.fn(() => ({
  countryCode: 'US',
  loading: false,
}));

jest.mock('@app/hooks/use-device-location', () => ({
  __esModule: true,
  default: () => mockDeviceLocation(),
}));

const mockAddListener = jest.fn();
const mockNavigate = jest.fn();

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({
    navigate: mockNavigate,
    addListener: mockAddListener,
  }),
}));

const mockAddress: ShippingAddress = {
  firstName: 'Satoshi',
  lastName: 'Nakamoto',
  line1: '123 Main Street',
  line2: 'Apt 4B',
  city: 'New York',
  region: 'NY',
  postalCode: '10001',
  countryCode: 'US',
};

describe('useOrderCardFlow', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockAddListener.mockReturnValue(jest.fn());
    mockDeviceLocation.mockReturnValue({ countryCode: 'US', loading: false });
  });

  describe('initial state with existing address', () => {
    it('starts at Step.Shipping', async () => {
      const { result } = await renderHook(() => useOrderCardFlow({ initialAddress: mockAddress }));

      expect(result.current.step).toBe(Step.Shipping);
    });

    it('has selectedDelivery as standard', async () => {
      const { result } = await renderHook(() => useOrderCardFlow({ initialAddress: mockAddress }));

      expect(result.current.state.selectedDelivery).toBe('standard');
    });

    it('has useRegisteredAddress as true when address exists', async () => {
      const { result } = await renderHook(() => useOrderCardFlow({ initialAddress: mockAddress }));

      expect(result.current.state.useRegisteredAddress).toBe(true);
    });

    it('has customAddress from initial address', async () => {
      const { result } = await renderHook(() => useOrderCardFlow({ initialAddress: mockAddress }));

      expect(result.current.state.customAddress).toEqual(mockAddress);
    });
  });

  describe('initial state with null address', () => {
    it('has useRegisteredAddress as false when no address', async () => {
      const { result } = await renderHook(() => useOrderCardFlow({ initialAddress: null }));

      expect(result.current.state.useRegisteredAddress).toBe(false);
    });

    it('has default customAddress with country and region when no address', async () => {
      const { result } = await renderHook(() => useOrderCardFlow({ initialAddress: null }));

      expect(result.current.state.customAddress).toEqual({
        firstName: '',
        lastName: '',
        line1: '',
        line2: '',
        city: '',
        region: 'AL',
        postalCode: '',
        countryCode: 'US',
      });
    });
  });

  describe('device location default', () => {
    it('uses detected country as default when no initial address', async () => {
      mockDeviceLocation.mockReturnValue({ countryCode: 'AR', loading: false });

      const { result } = await renderHook(() => useOrderCardFlow({ initialAddress: null }));

      expect(result.current.state.customAddress.countryCode).toBe('AR');
      expect(result.current.state.customAddress.region).toBe('AL');
    });

    it('ignores detected country when initial address is provided', async () => {
      mockDeviceLocation.mockReturnValue({ countryCode: 'AR', loading: false });

      const { result } = await renderHook(() => useOrderCardFlow({ initialAddress: mockAddress }));

      expect(result.current.state.customAddress.countryCode).toBe('US');
    });
  });

  describe('late initialAddress sync', () => {
    it('syncs when initialAddress transitions from null to a value', async () => {
      const { result, rerender } = await renderHook(
        ({ initialAddress }: { initialAddress: ShippingAddress | null }) =>
          useOrderCardFlow({ initialAddress }),
        { initialProps: { initialAddress: null as ShippingAddress | null } },
      );

      expect(result.current.state.useRegisteredAddress).toBe(false);

      await rerender({ initialAddress: mockAddress });

      expect(result.current.state.useRegisteredAddress).toBe(true);
      expect(result.current.state.customAddress).toEqual(mockAddress);
    });

    it('does not re-sync if already initialized with an address', async () => {
      const newAddress: ShippingAddress = {
        ...mockAddress,
        firstName: 'Different',
      };

      const { result, rerender } = await renderHook(
        ({ initialAddress }: { initialAddress: ShippingAddress | null }) =>
          useOrderCardFlow({ initialAddress }),
        { initialProps: { initialAddress: mockAddress as ShippingAddress | null } },
      );

      await rerender({ initialAddress: newAddress });

      expect(result.current.state.customAddress).toEqual(mockAddress);
    });
  });

  describe('toggleUseRegisteredAddress', () => {
    it('toggles from true to false', async () => {
      const { result } = await renderHook(() => useOrderCardFlow({ initialAddress: mockAddress }));

      await act(() => {
        result.current.toggleUseRegisteredAddress();
      });

      expect(result.current.state.useRegisteredAddress).toBe(false);
    });

    it('toggles back to true', async () => {
      const { result } = await renderHook(() => useOrderCardFlow({ initialAddress: mockAddress }));

      await act(() => {
        result.current.toggleUseRegisteredAddress();
      });

      await act(() => {
        result.current.toggleUseRegisteredAddress();
      });

      expect(result.current.state.useRegisteredAddress).toBe(true);
    });
  });

  describe('setCustomAddress', () => {
    it('updates custom address', async () => {
      const { result } = await renderHook(() => useOrderCardFlow({ initialAddress: mockAddress }));

      const newAddress: ShippingAddress = {
        firstName: 'Joe',
        lastName: 'Nakamoto',
        line1: '456 Oak Avenue',
        line2: '',
        city: 'Austin',
        region: 'TX',
        postalCode: '73301',
        countryCode: 'US',
      };

      await act(() => {
        result.current.setCustomAddress(newAddress);
      });

      expect(result.current.state.customAddress).toEqual(newAddress);
    });
  });

  describe('goToNextStep', () => {
    it('advances from step 1 to step 2', async () => {
      const { result } = await renderHook(() => useOrderCardFlow({ initialAddress: mockAddress }));

      await act(() => {
        result.current.goToNextStep();
      });

      expect(result.current.step).toBe(Step.Confirm);
    });

    it('does not advance past step 2', async () => {
      const { result } = await renderHook(() => useOrderCardFlow({ initialAddress: mockAddress }));

      await act(() => {
        result.current.goToNextStep();
      });

      await act(() => {
        result.current.goToNextStep();
      });

      expect(result.current.step).toBe(Step.Confirm);
    });
  });

  describe('completeFlow', () => {
    it('allows navigation after completing flow', async () => {
      const { result } = await renderHook(() => useOrderCardFlow({ initialAddress: mockAddress }));

      await act(() => {
        result.current.goToNextStep();
      });

      await act(() => {
        result.current.completeFlow();
      });

      const listener = mockAddListener.mock.calls[mockAddListener.mock.calls.length - 1][1];
      const event = { preventDefault: jest.fn() };
      listener(event);

      expect(event.preventDefault).not.toHaveBeenCalled();
    });
  });

  describe('navigation listener', () => {
    it('registers beforeRemove listener on mount', async () => {
      await renderHook(() => useOrderCardFlow({ initialAddress: mockAddress }));

      expect(mockAddListener).toHaveBeenCalledWith('beforeRemove', expect.any(Function));
    });

    it('returns unsubscribe function', async () => {
      const unsubscribe = jest.fn();
      mockAddListener.mockReturnValue(unsubscribe);

      const { unmount } = await renderHook(() => useOrderCardFlow({ initialAddress: mockAddress }));

      await unmount();

      expect(unsubscribe).toHaveBeenCalled();
    });

    it('prevents back navigation at step 2', async () => {
      const { result } = await renderHook(() => useOrderCardFlow({ initialAddress: mockAddress }));

      await act(() => {
        result.current.goToNextStep();
      });

      const listener = mockAddListener.mock.calls[mockAddListener.mock.calls.length - 1][1];
      const event = { preventDefault: jest.fn() };
      await act(() => {
        listener(event);
      });

      expect(event.preventDefault).toHaveBeenCalled();
      expect(result.current.step).toBe(Step.Shipping);
    });

    it('does not prevent back navigation at step 1', async () => {
      await renderHook(() => useOrderCardFlow({ initialAddress: mockAddress }));

      const listener = mockAddListener.mock.calls[0][1];
      const event = { preventDefault: jest.fn() };
      listener(event);

      expect(event.preventDefault).not.toHaveBeenCalled();
    });
  });
});
