import {
  Step,
  useReplaceCardFlow,
} from '@app/screens/card-screen/replace-card-screens/hooks/use-replace-card-flow';
import type { ShippingAddress } from '@app/screens/card-screen/types';
import { act, renderHook } from '@testing-library/react-native';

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

const emptyAddress: ShippingAddress = {
  firstName: '',
  lastName: '',
  line1: '',
  line2: '',
  city: '',
  region: '',
  postalCode: '',
  countryCode: '',
};

const renderPhysicalFlow = async () =>
  renderHook(() => useReplaceCardFlow({ isVirtualCard: false, initialAddress: mockAddress }));

const renderVirtualFlow = async () =>
  renderHook(() => useReplaceCardFlow({ isVirtualCard: true, initialAddress: mockAddress }));

describe('useReplaceCardFlow', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockAddListener.mockReturnValue(jest.fn());
  });

  describe('initial state', () => {
    it('starts at ReportIssue step', async () => {
      const { result } = await renderPhysicalFlow();

      expect(result.current.currentStep).toBe('ReportIssue');
    });

    it('has stepNumber 1', async () => {
      const { result } = await renderPhysicalFlow();

      expect(result.current.stepNumber).toBe(1);
    });

    it('has totalSteps 3 for physical card', async () => {
      const { result } = await renderPhysicalFlow();

      expect(result.current.totalSteps).toBe(3);
    });

    it('orders ReportIssue, Delivery, Confirm for a physical card', async () => {
      const { result } = await renderPhysicalFlow();

      expect(result.current.stepOrder).toEqual([Step.ReportIssue, Step.Delivery, Step.Confirm]);
      expect(Step).toEqual({
        ReportIssue: 'ReportIssue',
        Delivery: 'Delivery',
        Confirm: 'Confirm',
      });
    });

    it('orders ReportIssue, Confirm for a virtual card', async () => {
      const { result } = await renderVirtualFlow();

      expect(result.current.stepOrder).toEqual([Step.ReportIssue, Step.Confirm]);
    });

    it('has totalSteps 2 for virtual card', async () => {
      const { result } = await renderVirtualFlow();

      expect(result.current.totalSteps).toBe(2);
    });

    it('has null selectedIssue', async () => {
      const { result } = await renderPhysicalFlow();

      expect(result.current.state.selectedIssue).toBeNull();
    });

    it('has null selectedDelivery', async () => {
      const { result } = await renderPhysicalFlow();

      expect(result.current.state.selectedDelivery).toBeNull();
    });

    it('has useRegisteredAddress as true when initialAddress exists', async () => {
      const { result } = await renderPhysicalFlow();

      expect(result.current.state.useRegisteredAddress).toBe(true);
    });

    it('has useRegisteredAddress as false when initialAddress is null', async () => {
      const { result } = await renderHook(() =>
        useReplaceCardFlow({ isVirtualCard: false, initialAddress: null }),
      );

      expect(result.current.state.useRegisteredAddress).toBe(false);
    });

    it('uses initialAddress for customAddress', async () => {
      const { result } = await renderPhysicalFlow();

      expect(result.current.state.customAddress).toEqual(mockAddress);
    });

    it('uses empty address when initialAddress is null', async () => {
      const { result } = await renderHook(() =>
        useReplaceCardFlow({ isVirtualCard: false, initialAddress: null }),
      );

      expect(result.current.state.customAddress).toEqual(emptyAddress);
    });
  });

  describe('registered address that arrives late', () => {
    const otherAddress: ShippingAddress = { ...mockAddress, line1: '1 Other Street' };

    const renderLoadingFlow = () =>
      renderHook(
        ({ initialAddress }: { initialAddress: ShippingAddress | null }) =>
          useReplaceCardFlow({ isVirtualCard: false, initialAddress }),
        { initialProps: { initialAddress: null as ShippingAddress | null } },
      );

    it('takes it as the address to ship to', async () => {
      const { result, rerender } = await renderLoadingFlow();

      await rerender({ initialAddress: mockAddress });

      expect(result.current.state.useRegisteredAddress).toBe(true);
      expect(result.current.state.customAddress).toEqual(mockAddress);
    });

    it('takes it only once', async () => {
      const { result, rerender } = await renderLoadingFlow();

      await rerender({ initialAddress: mockAddress });
      await rerender({ initialAddress: otherAddress });

      expect(result.current.state.customAddress).toEqual(mockAddress);
    });

    it('keeps an address the member typed before it arrived', async () => {
      const typed: ShippingAddress = { ...emptyAddress, line1: '500 Market Street' };
      const { result, rerender } = await renderLoadingFlow();

      await act(() => result.current.setCustomAddress(typed));
      await rerender({ initialAddress: mockAddress });

      expect(result.current.state.useRegisteredAddress).toBe(false);
      expect(result.current.state.customAddress).toEqual(typed);
    });

    it("keeps the member's choice of the checkbox before it arrived", async () => {
      const { result, rerender } = await renderLoadingFlow();

      await act(() => result.current.toggleUseRegisteredAddress());
      await act(() => result.current.toggleUseRegisteredAddress());
      await rerender({ initialAddress: mockAddress });

      expect(result.current.state.useRegisteredAddress).toBe(false);
      expect(result.current.state.customAddress).toEqual(emptyAddress);
    });
  });

  describe('setSelectedIssue', () => {
    it('sets lost issue', async () => {
      const { result } = await renderPhysicalFlow();

      await act(() => {
        result.current.setSelectedIssue('lost');
      });

      expect(result.current.state.selectedIssue).toBe('lost');
    });

    it('sets stolen issue', async () => {
      const { result } = await renderPhysicalFlow();

      await act(() => {
        result.current.setSelectedIssue('stolen');
      });

      expect(result.current.state.selectedIssue).toBe('stolen');
    });

    it('sets damaged issue', async () => {
      const { result } = await renderPhysicalFlow();

      await act(() => {
        result.current.setSelectedIssue('damaged');
      });

      expect(result.current.state.selectedIssue).toBe('damaged');
    });
  });

  describe('setSelectedDelivery', () => {
    it('sets standard delivery', async () => {
      const { result } = await renderPhysicalFlow();

      await act(() => {
        result.current.setSelectedDelivery('standard');
      });

      expect(result.current.state.selectedDelivery).toBe('standard');
    });

    it('sets express delivery', async () => {
      const { result } = await renderPhysicalFlow();

      await act(() => {
        result.current.setSelectedDelivery('express');
      });

      expect(result.current.state.selectedDelivery).toBe('express');
    });
  });

  describe('toggleUseRegisteredAddress', () => {
    it('toggles from true to false', async () => {
      const { result } = await renderPhysicalFlow();

      await act(() => {
        result.current.toggleUseRegisteredAddress();
      });

      expect(result.current.state.useRegisteredAddress).toBe(false);
    });

    it('toggles back to true', async () => {
      const { result } = await renderPhysicalFlow();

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
      const { result } = await renderPhysicalFlow();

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

  describe('goToNextStep - physical', () => {
    it('advances from ReportIssue to Delivery', async () => {
      const { result } = await renderPhysicalFlow();

      await act(() => {
        result.current.goToNextStep();
      });

      expect(result.current.currentStep).toBe('Delivery');
      expect(result.current.stepNumber).toBe(2);
    });

    it('advances from Delivery to Confirm', async () => {
      const { result } = await renderPhysicalFlow();

      await act(() => {
        result.current.goToNextStep();
      });

      await act(() => {
        result.current.goToNextStep();
      });

      expect(result.current.currentStep).toBe('Confirm');
      expect(result.current.stepNumber).toBe(3);
    });

    it('does not advance past Confirm', async () => {
      const { result } = await renderPhysicalFlow();

      await act(() => {
        result.current.goToNextStep();
      });

      await act(() => {
        result.current.goToNextStep();
      });

      await act(() => {
        result.current.goToNextStep();
      });

      expect(result.current.currentStep).toBe('Confirm');
      expect(result.current.stepNumber).toBe(3);
    });
  });

  describe('goToNextStep - virtual', () => {
    it('advances from ReportIssue to Confirm (skips Delivery)', async () => {
      const { result } = await renderVirtualFlow();

      await act(() => {
        result.current.goToNextStep();
      });

      expect(result.current.currentStep).toBe('Confirm');
      expect(result.current.stepNumber).toBe(2);
    });

    it('does not advance past Confirm', async () => {
      const { result } = await renderVirtualFlow();

      await act(() => {
        result.current.goToNextStep();
      });

      await act(() => {
        result.current.goToNextStep();
      });

      expect(result.current.currentStep).toBe('Confirm');
      expect(result.current.stepNumber).toBe(2);
    });
  });

  describe('completeFlow', () => {
    it('lets the screen be removed without stepping back once complete', async () => {
      const { result } = await renderPhysicalFlow();

      await act(() => {
        result.current.goToNextStep();
        result.current.goToNextStep();
      });
      await act(() => {
        result.current.completeFlow();
      });

      const listener = mockAddListener.mock.calls[mockAddListener.mock.calls.length - 1][1];
      const event = { preventDefault: jest.fn() };

      await act(() => {
        listener(event);
      });

      expect(event.preventDefault).not.toHaveBeenCalled();
      expect(result.current.currentStep).toBe('Confirm');
      expect(result.current.stepNumber).toBe(3);
    });
  });

  describe('navigation listener', () => {
    it('registers beforeRemove listener', async () => {
      await renderPhysicalFlow();

      expect(mockAddListener).toHaveBeenCalledWith('beforeRemove', expect.any(Function));
    });

    it('returns unsubscribe function', async () => {
      const unsubscribe = jest.fn();
      mockAddListener.mockReturnValue(unsubscribe);

      const { unmount } = await renderPhysicalFlow();

      await unmount();

      expect(unsubscribe).toHaveBeenCalled();
    });

    it('prevents back at Delivery (physical), goes to ReportIssue', async () => {
      const { result } = await renderPhysicalFlow();

      await act(() => {
        result.current.goToNextStep();
      });

      expect(result.current.currentStep).toBe('Delivery');

      const listener = mockAddListener.mock.calls[mockAddListener.mock.calls.length - 1][1];
      const event = { preventDefault: jest.fn() };

      await act(() => {
        listener(event);
      });

      expect(event.preventDefault).toHaveBeenCalled();
      expect(result.current.currentStep).toBe('ReportIssue');
    });

    it('prevents back at Confirm (virtual), goes to ReportIssue', async () => {
      const { result } = await renderVirtualFlow();

      await act(() => {
        result.current.goToNextStep();
      });

      expect(result.current.currentStep).toBe('Confirm');

      const listener = mockAddListener.mock.calls[mockAddListener.mock.calls.length - 1][1];
      const event = { preventDefault: jest.fn() };

      await act(() => {
        listener(event);
      });

      expect(event.preventDefault).toHaveBeenCalled();
      expect(result.current.currentStep).toBe('ReportIssue');
    });

    it('does not prevent back at ReportIssue', async () => {
      await renderPhysicalFlow();

      const listener = mockAddListener.mock.calls[0][1];
      const event = { preventDefault: jest.fn() };

      await act(() => {
        listener(event);
      });

      expect(event.preventDefault).not.toHaveBeenCalled();
    });
  });

  describe('multi-step flow', () => {
    it('physical: progresses through all 3 steps', async () => {
      const { result } = await renderPhysicalFlow();

      expect(result.current.currentStep).toBe('ReportIssue');
      expect(result.current.stepNumber).toBe(1);

      await act(() => {
        result.current.setSelectedIssue('lost');
        result.current.goToNextStep();
      });

      expect(result.current.currentStep).toBe('Delivery');
      expect(result.current.stepNumber).toBe(2);
      expect(result.current.state.selectedIssue).toBe('lost');

      await act(() => {
        result.current.setSelectedDelivery('standard');
        result.current.goToNextStep();
      });

      expect(result.current.currentStep).toBe('Confirm');
      expect(result.current.stepNumber).toBe(3);
      expect(result.current.state.selectedDelivery).toBe('standard');
    });

    it('virtual: progresses through 2 steps (skips Delivery)', async () => {
      const { result } = await renderVirtualFlow();

      expect(result.current.currentStep).toBe('ReportIssue');
      expect(result.current.stepNumber).toBe(1);

      await act(() => {
        result.current.setSelectedIssue('stolen');
        result.current.goToNextStep();
      });

      expect(result.current.currentStep).toBe('Confirm');
      expect(result.current.stepNumber).toBe(2);
      expect(result.current.state.selectedIssue).toBe('stolen');
    });
  });
});
