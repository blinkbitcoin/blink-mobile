import { usePinFlow } from '@app/screens/card-screen/pin-screens/hooks/use-pin-flow';
import { act, renderHook } from '@testing-library/react-native';

const mockAddListener = jest.fn();
const mockNavigate = jest.fn();

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({
    navigate: mockNavigate,
    addListener: mockAddListener,
  }),
}));

describe('usePinFlow', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockAddListener.mockReturnValue(jest.fn());
  });

  describe('initial state', () => {
    it('starts at step 1', async () => {
      const { result } = await renderHook(() => usePinFlow({ totalSteps: 2 }));

      expect(result.current.step).toBe(1);
    });

    it('has empty stored pin', async () => {
      const { result } = await renderHook(() => usePinFlow({ totalSteps: 2 }));

      expect(result.current.storedPin).toBe('');
    });

    it('has empty error message', async () => {
      const { result } = await renderHook(() => usePinFlow({ totalSteps: 2 }));

      expect(result.current.errorMessage).toBe('');
    });

    it('has resetTrigger at 0', async () => {
      const { result } = await renderHook(() => usePinFlow({ totalSteps: 2 }));

      expect(result.current.resetTrigger).toBe(0);
    });

    it('has showConfirmButton as false', async () => {
      const { result } = await renderHook(() => usePinFlow({ totalSteps: 2 }));

      expect(result.current.showConfirmButton).toBe(false);
    });
  });

  describe('goToNextStep', () => {
    it('increments step by 1', async () => {
      const { result } = await renderHook(() => usePinFlow({ totalSteps: 3 }));

      await act(() => {
        result.current.goToNextStep();
      });

      expect(result.current.step).toBe(2);
    });

    it('increments resetTrigger', async () => {
      const { result } = await renderHook(() => usePinFlow({ totalSteps: 3 }));

      const initialResetTrigger = result.current.resetTrigger;

      await act(() => {
        result.current.goToNextStep();
      });

      expect(result.current.resetTrigger).toBe(initialResetTrigger + 1);
    });

    it('can advance to final step', async () => {
      const { result } = await renderHook(() => usePinFlow({ totalSteps: 2 }));

      await act(() => {
        result.current.goToNextStep();
      });

      expect(result.current.step).toBe(2);
    });
  });

  describe('showError', () => {
    it('sets error message', async () => {
      const { result } = await renderHook(() => usePinFlow({ totalSteps: 2 }));

      await act(() => {
        result.current.showError('Invalid PIN');
      });

      expect(result.current.errorMessage).toBe('Invalid PIN');
    });

    it('increments resetTrigger', async () => {
      const { result } = await renderHook(() => usePinFlow({ totalSteps: 2 }));

      const initialResetTrigger = result.current.resetTrigger;

      await act(() => {
        result.current.showError('Invalid PIN');
      });

      expect(result.current.resetTrigger).toBe(initialResetTrigger + 1);
    });
  });

  describe('confirmPin', () => {
    it('sets showConfirmButton to true', async () => {
      const { result } = await renderHook(() => usePinFlow({ totalSteps: 2 }));

      await act(() => {
        result.current.confirmPin();
      });

      expect(result.current.showConfirmButton).toBe(true);
    });
  });

  describe('completeFlow', () => {
    it('marks flow as complete', async () => {
      const { result } = await renderHook(() => usePinFlow({ totalSteps: 2 }));

      await act(() => {
        result.current.completeFlow();
      });

      expect(result.current).toBeTruthy();
    });
  });

  describe('handlePinChange', () => {
    it('clears error message when there is one', async () => {
      const { result } = await renderHook(() => usePinFlow({ totalSteps: 2 }));

      await act(() => {
        result.current.showError('Invalid PIN');
      });

      expect(result.current.errorMessage).toBe('Invalid PIN');

      await act(() => {
        result.current.handlePinChange();
      });

      expect(result.current.errorMessage).toBe('');
    });

    it('hides confirm button when shown', async () => {
      const { result } = await renderHook(() => usePinFlow({ totalSteps: 2 }));

      await act(() => {
        result.current.confirmPin();
      });

      expect(result.current.showConfirmButton).toBe(true);

      await act(() => {
        result.current.handlePinChange();
      });

      expect(result.current.showConfirmButton).toBe(false);
    });

    it('does nothing when no error and no confirm button', async () => {
      const { result } = await renderHook(() => usePinFlow({ totalSteps: 2 }));

      await act(() => {
        result.current.handlePinChange();
      });

      expect(result.current.errorMessage).toBe('');
      expect(result.current.showConfirmButton).toBe(false);
    });
  });

  describe('setStoredPin', () => {
    it('stores the pin value', async () => {
      const { result } = await renderHook(() => usePinFlow({ totalSteps: 2 }));

      await act(() => {
        result.current.setStoredPin('1234');
      });

      expect(result.current.storedPin).toBe('1234');
    });

    it('can update stored pin', async () => {
      const { result } = await renderHook(() => usePinFlow({ totalSteps: 2 }));

      await act(() => {
        result.current.setStoredPin('1234');
      });

      await act(() => {
        result.current.setStoredPin('5678');
      });

      expect(result.current.storedPin).toBe('5678');
    });
  });

  describe('navigation listener', () => {
    it('registers beforeRemove listener on mount', async () => {
      await renderHook(() => usePinFlow({ totalSteps: 2 }));

      expect(mockAddListener).toHaveBeenCalledWith('beforeRemove', expect.any(Function));
    });

    const fireBeforeRemove = () => {
      const listener = mockAddListener.mock.calls[mockAddListener.mock.calls.length - 1][1];
      const event = { preventDefault: jest.fn() };
      listener(event);
      return event;
    };

    it('lets the screen be removed when on the first step', async () => {
      await renderHook(() => usePinFlow({ totalSteps: 2 }));

      let event: { preventDefault: jest.Mock } | undefined;
      await act(() => {
        event = fireBeforeRemove();
      });

      expect(event?.preventDefault).not.toHaveBeenCalled();
    });

    it('steps back instead of leaving when past the first step', async () => {
      const { result } = await renderHook(() => usePinFlow({ totalSteps: 3 }));

      await act(() => {
        result.current.setStoredPin('1234');
        result.current.goToNextStep();
      });
      await act(() => {
        result.current.showError('PINs do not match');
        result.current.confirmPin();
      });
      const triggerBefore = result.current.resetTrigger;

      let event: { preventDefault: jest.Mock } | undefined;
      await act(() => {
        event = fireBeforeRemove();
      });

      expect(event?.preventDefault).toHaveBeenCalledTimes(1);
      expect(result.current.step).toBe(1);
      expect(result.current.errorMessage).toBe('');
      expect(result.current.showConfirmButton).toBe(false);
      expect(result.current.resetTrigger).toBe(triggerBefore + 1);
      // Not on the final step, so the stored pin is kept
      expect(result.current.storedPin).toBe('1234');
    });

    it('clears the stored pin when stepping back from the final step', async () => {
      const { result } = await renderHook(() => usePinFlow({ totalSteps: 2 }));

      await act(() => {
        result.current.setStoredPin('1234');
        result.current.goToNextStep();
      });

      let event: { preventDefault: jest.Mock } | undefined;
      await act(() => {
        event = fireBeforeRemove();
      });

      expect(event?.preventDefault).toHaveBeenCalledTimes(1);
      expect(result.current.step).toBe(1);
      expect(result.current.storedPin).toBe('');
    });

    it('lets the screen be removed once the flow is complete', async () => {
      const { result } = await renderHook(() => usePinFlow({ totalSteps: 2 }));

      await act(() => {
        result.current.goToNextStep();
      });
      await act(() => {
        result.current.completeFlow();
      });

      let event: { preventDefault: jest.Mock } | undefined;
      await act(() => {
        event = fireBeforeRemove();
      });

      expect(event?.preventDefault).not.toHaveBeenCalled();
      expect(result.current.step).toBe(2);
    });

    describe('in a flow that starts past its first step', () => {
      it('starts on the step it is given', async () => {
        const { result } = await renderHook(() => usePinFlow({ totalSteps: 3, firstStep: 2 }));

        expect(result.current.step).toBe(2);
      });

      it('lets the screen be removed from the step it started on', async () => {
        await renderHook(() => usePinFlow({ totalSteps: 3, firstStep: 2 }));

        let event: { preventDefault: jest.Mock } | undefined;
        await act(() => {
          event = fireBeforeRemove();
        });

        expect(event?.preventDefault).not.toHaveBeenCalled();
      });

      it('steps back to the step it started on, not before it', async () => {
        const { result } = await renderHook(() => usePinFlow({ totalSteps: 3, firstStep: 2 }));

        await act(() => {
          result.current.setStoredPin('2580');
          result.current.goToNextStep();
        });

        let event: { preventDefault: jest.Mock } | undefined;
        await act(() => {
          event = fireBeforeRemove();
        });

        expect(event?.preventDefault).toHaveBeenCalledTimes(1);
        expect(result.current.step).toBe(2);
        expect(result.current.storedPin).toBe('');
      });
    });

    it('returns unsubscribe function', async () => {
      const unsubscribe = jest.fn();
      mockAddListener.mockReturnValue(unsubscribe);

      const { unmount } = await renderHook(() => usePinFlow({ totalSteps: 2 }));

      await unmount();

      expect(unsubscribe).toHaveBeenCalled();
    });
  });

  describe('multi-step flow', () => {
    it('progresses through all steps', async () => {
      const { result } = await renderHook(() => usePinFlow({ totalSteps: 3 }));

      expect(result.current.step).toBe(1);

      await act(() => {
        result.current.goToNextStep();
      });

      expect(result.current.step).toBe(2);

      await act(() => {
        result.current.goToNextStep();
      });

      expect(result.current.step).toBe(3);
    });

    it('maintains state across steps', async () => {
      const { result } = await renderHook(() => usePinFlow({ totalSteps: 3 }));

      await act(() => {
        result.current.setStoredPin('1234');
        result.current.goToNextStep();
      });

      expect(result.current.storedPin).toBe('1234');
      expect(result.current.step).toBe(2);
    });
  });

  describe('error handling flow', () => {
    it('shows error then clears on pin change', async () => {
      const { result } = await renderHook(() => usePinFlow({ totalSteps: 2 }));

      await act(() => {
        result.current.showError('PINs do not match');
      });

      expect(result.current.errorMessage).toBe('PINs do not match');

      await act(() => {
        result.current.handlePinChange();
      });

      expect(result.current.errorMessage).toBe('');
    });
  });

  describe('confirm flow', () => {
    it('shows confirm button then hides on pin change', async () => {
      const { result } = await renderHook(() => usePinFlow({ totalSteps: 2 }));

      await act(() => {
        result.current.confirmPin();
      });

      expect(result.current.showConfirmButton).toBe(true);

      await act(() => {
        result.current.handlePinChange();
      });

      expect(result.current.showConfirmButton).toBe(false);
    });
  });
});
