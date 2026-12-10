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

jest.mock('@app/utils/address-metadata', () => ({
  getRegionsByCountry: () => [{ value: 'AL', label: 'Alabama' }],
}));

jest.mock('@app/hooks/use-device-location', () => ({
  __esModule: true,
  default: () => ({ countryCode: 'US', loading: false }),
}));

const renderPhysicalFlow = async () =>
  renderHook(() =>
    useReplaceCardFlow({
      cardId: 'card-123',
      isVirtualCard: false,
      initialAddress: mockAddress,
    }),
  );

const renderVirtualFlow = async () =>
  renderHook(() =>
    useReplaceCardFlow({
      cardId: 'card-123',
      isVirtualCard: true,
      initialAddress: mockAddress,
    }),
  );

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

    /** The courier is the only delivery offered, so it starts chosen. */
    it('starts with the courier chosen', async () => {
      const { result } = await renderPhysicalFlow();

      expect(result.current.state.selectedDelivery).toBe('courier');
    });

    /** The KYC address is a choice, unticked by default (D42, D123). */
    it('starts without the KYC address chosen', async () => {
      const { result } = await renderPhysicalFlow();

      expect(result.current.state.useKycAddress).toBe(false);
    });

    /** A new address, never the one on file: only the cardholder's name carries over. */
    it("starts the address form with the cardholder's name and empty lines", async () => {
      const { result } = await renderPhysicalFlow();

      expect(result.current.state.customAddress).toEqual({
        firstName: 'Satoshi',
        lastName: 'Nakamoto',
        line1: '',
        line2: '',
        city: '',
        region: 'AL',
        postalCode: '',
        countryCode: 'US',
      });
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

  /** Lost and stolen lock the card before the request; the flow keeps whether it did,
   *  so it undoes only its own lock. */
  describe('setLockedByFlow', () => {
    it('starts with no lock of its own', () => {
      const { result } = renderPhysicalFlow();

      expect(result.current.state.isLockedByFlow).toBe(false);
    });

    /** Leaving the screen and coming back still knows the lock is the flow's. */
    it('remembers its lock when the screen is opened again', () => {
      const first = renderHook(() =>
        useReplaceCardFlow({
          cardId: 'card-left',
          isVirtualCard: false,
          initialAddress: mockAddress,
        }),
      );
      act(() => {
        first.result.current.setLockedByFlow(true);
      });
      first.unmount();

      const second = renderHook(() =>
        useReplaceCardFlow({
          cardId: 'card-left',
          isVirtualCard: false,
          initialAddress: mockAddress,
        }),
      );

      expect(second.result.current.state.isLockedByFlow).toBe(true);
    });

    it('forgets its lock once the request goes', () => {
      const first = renderHook(() =>
        useReplaceCardFlow({
          cardId: 'card-sent',
          isVirtualCard: false,
          initialAddress: mockAddress,
        }),
      );
      act(() => {
        first.result.current.setLockedByFlow(true);
      });
      act(() => {
        first.result.current.completeFlow();
      });
      first.unmount();

      const second = renderHook(() =>
        useReplaceCardFlow({
          cardId: 'card-sent',
          isVirtualCard: false,
          initialAddress: mockAddress,
        }),
      );

      expect(second.result.current.state.isLockedByFlow).toBe(false);
    });

    it('keeps that it locked the card, then that it unlocked it', () => {
      const { result } = renderPhysicalFlow();

      act(() => {
        result.current.setLockedByFlow(true);
      });
      expect(result.current.state.isLockedByFlow).toBe(true);

      act(() => {
        result.current.setLockedByFlow(false);
      });
      expect(result.current.state.isLockedByFlow).toBe(false);
    });
  });

  describe('setSelectedDelivery', () => {
    it('sets the chosen delivery', async () => {
      const { result } = await renderPhysicalFlow();

      await act(() => {
        result.current.setSelectedDelivery('snailMail');
      });

      expect(result.current.state.selectedDelivery).toBe('snailMail');
    });
  });

  describe('toggleUseKycAddress', () => {
    it('chooses the KYC address, then lets it go', async () => {
      const { result } = await renderPhysicalFlow();

      await act(() => {
        result.current.toggleUseKycAddress();
      });
      expect(result.current.state.useKycAddress).toBe(true);

      await act(() => {
        result.current.toggleUseKycAddress();
      });
      expect(result.current.state.useKycAddress).toBe(false);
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
        result.current.goToNextStep();
      });

      expect(result.current.currentStep).toBe('Confirm');
      expect(result.current.stepNumber).toBe(3);
      expect(result.current.state.selectedDelivery).toBe('courier');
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
