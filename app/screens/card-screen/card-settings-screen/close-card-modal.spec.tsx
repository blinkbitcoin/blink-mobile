import { loadLocale } from '@app/i18n/i18n-util.sync';
import { CloseCardModal } from '@app/screens/card-screen/card-settings-screen/close-card-modal';
import { act, fireEvent, render } from '@testing-library/react-native';
import type React from 'react';
import { Alert } from 'react-native';
import { flushEffects } from '../../../../__tests__/helpers/flush-effects';
import { ContextForScreen } from '../../../../__tests__/screens/helper';

jest.mock('react-native-reanimated', () => {
  const RNView = jest.requireActual<typeof import('react-native')>('react-native').View;
  return {
    __esModule: true,
    // The official mock first, so whatever gesture-handler 3 calls into
    // Reanimated is there; this spec's own entries below still win.
    ...jest.requireActual('react-native-reanimated/mock'),
    default: {
      ...jest.requireActual('react-native-reanimated/mock').default,
      View: RNView,
      createAnimatedComponent: (component: React.ComponentType) => component,
    },
    useSharedValue: (initial: number) => ({ value: initial }),
    useAnimatedStyle: () => ({}),
    withTiming: (value: number) => value,
    interpolateColor: () => 'transparent',
  };
});

type RecordedModalProps = {
  primaryButtonDisabled?: boolean;
  primaryButtonLoading?: boolean;
  primaryButtonOnPress?: () => void;
};

/** The real CustomModal, recording the props it is rendered with. */
const mockCustomModalProps = jest.fn<void, [RecordedModalProps]>();
jest.mock('@app/components/custom-modal/custom-modal', () => {
  const actual = jest.requireActual('@app/components/custom-modal/custom-modal');
  const RealCustomModal = actual.default as React.ComponentType<RecordedModalProps>;
  return {
    __esModule: true,
    ...actual,
    default: (props: RecordedModalProps) => {
      mockCustomModalProps(props);
      return <RealCustomModal {...props} />;
    },
  };
});

/** The props of the latest CustomModal render. */
const customModalProps = (): RecordedModalProps => {
  const last = mockCustomModalProps.mock.lastCall;
  if (!last) throw new Error('CustomModal did not render');
  return last[0];
};

const mockOnClose = jest.fn();
const mockOnCloseCard = jest.fn();

describe('CloseCardModal', () => {
  beforeEach(() => {
    loadLocale('en');
    jest.clearAllMocks();
  });

  // CustomModal (react-native-modal) runs ~300ms entrance/backdrop animations
  // on real timers whose Animated updates land after the synchronous test body
  // returns. Wait the animations out inside act() so they neither warn nor leak
  // into the next test.
  afterEach(async () => {
    await act(async () => {
      await new Promise<void>((resolve) => {
        setTimeout(resolve, 400);
      });
    });
    await flushEffects();
    await flushEffects();
  });

  const renderModal = async (overrides = {}) =>
    render(
      <ContextForScreen>
        <CloseCardModal
          isVisible={true}
          onClose={mockOnClose}
          onCloseCard={mockOnCloseCard}
          loading={false}
          {...overrides}
        />
      </ContextForScreen>,
    );

  describe('rendering', () => {
    it('renders header title', async () => {
      const { getByText } = await renderModal();

      await flushEffects();

      expect(getByText('Close card account')).toBeTruthy();
    });

    it('renders warning text', async () => {
      const { getByText } = await renderModal();

      await flushEffects();

      expect(
        getByText(
          'This action is permanent. Your Blink Card will be canceled and cannot be reactivated.',
        ),
      ).toBeTruthy();
    });

    it('renders instruction text', async () => {
      const { getByText } = await renderModal();

      await flushEffects();

      expect(getByText('Please type "close" to confirm')).toBeTruthy();
    });

    it('renders text input with placeholder', async () => {
      const { getByPlaceholderText } = await renderModal();

      await flushEffects();

      expect(getByPlaceholderText('close').props.accessibilityLabel).toBe(
        'Please type "close" to confirm',
      );
    });

    it('renders confirm and cancel buttons', async () => {
      const { getByText } = await renderModal();

      await flushEffects();

      expect(getByText('Confirm')).toBeTruthy();
      expect(getByText('Cancel')).toBeTruthy();
    });
  });

  describe('text input validation', () => {
    it('enables confirm when user types close', async () => {
      const alertSpy = jest.spyOn(Alert, 'alert');
      const { getByText, getByPlaceholderText } = await renderModal();

      await flushEffects();

      await act(async () => {
        await fireEvent.changeText(getByPlaceholderText('close'), 'close');
      });

      await act(async () => {
        await fireEvent.press(getByText('Confirm'));
      });

      expect(alertSpy).toHaveBeenCalledTimes(1);
      alertSpy.mockRestore();
    });

    it('accepts case-insensitive input', async () => {
      const alertSpy = jest.spyOn(Alert, 'alert');
      const { getByText, getByPlaceholderText } = await renderModal();

      await flushEffects();

      await act(async () => {
        await fireEvent.changeText(getByPlaceholderText('close'), 'CLOSE');
      });

      await act(async () => {
        await fireEvent.press(getByText('Confirm'));
      });

      expect(alertSpy).toHaveBeenCalledTimes(1);
      alertSpy.mockRestore();
    });

    it('accepts input with surrounding whitespace', async () => {
      const alertSpy = jest.spyOn(Alert, 'alert');
      const { getByText, getByPlaceholderText } = await renderModal();

      await flushEffects();

      await act(async () => {
        await fireEvent.changeText(getByPlaceholderText('close'), '  close  ');
      });

      await act(async () => {
        await fireEvent.press(getByText('Confirm'));
      });

      expect(alertSpy).toHaveBeenCalledTimes(1);
      alertSpy.mockRestore();
    });

    it('does not enable confirm for partial input', async () => {
      const alertSpy = jest.spyOn(Alert, 'alert');
      const { getByText, getByPlaceholderText } = await renderModal();

      await flushEffects();

      await act(async () => {
        await fireEvent.changeText(getByPlaceholderText('close'), 'clo');
      });

      await act(async () => {
        await fireEvent.press(getByText('Confirm'));
      });

      expect(alertSpy).not.toHaveBeenCalled();
      alertSpy.mockRestore();
    });

    it('marks confirm disabled until close is typed', async () => {
      const { getByPlaceholderText } = await renderModal();

      await flushEffects();

      expect(customModalProps().primaryButtonDisabled).toBe(true);

      await act(async () => {
        await fireEvent.changeText(getByPlaceholderText('close'), 'close');
      });

      expect(customModalProps().primaryButtonDisabled).toBe(false);
    });

    it('ignores the confirm handler when it fires without the confirmation word', async () => {
      const alertSpy = jest.spyOn(Alert, 'alert');
      const { getByPlaceholderText } = await renderModal();

      await flushEffects();

      await act(async () => {
        await fireEvent.changeText(getByPlaceholderText('close'), 'nope');
      });

      // The disabled button never calls the handler, so invoke it directly to
      // prove the guard inside handleConfirm holds on its own.
      const { primaryButtonOnPress } = customModalProps();
      if (!primaryButtonOnPress) throw new Error('CustomModal got no primaryButtonOnPress');
      await act(async () => {
        primaryButtonOnPress();
      });

      expect(alertSpy).not.toHaveBeenCalled();
      alertSpy.mockRestore();
    });

    it('passes the loading flag to the confirm button', async () => {
      await renderModal({ loading: true });

      await flushEffects();

      expect(customModalProps().primaryButtonLoading).toBe(true);
    });

    it('does not enable confirm for empty input', async () => {
      const alertSpy = jest.spyOn(Alert, 'alert');
      const { getByText } = await renderModal();

      await flushEffects();

      await act(async () => {
        await fireEvent.press(getByText('Confirm'));
      });

      expect(alertSpy).not.toHaveBeenCalled();
      alertSpy.mockRestore();
    });
  });

  describe('cancel button', () => {
    it('calls onClose when cancel is pressed', async () => {
      const { getByText } = await renderModal();

      await flushEffects();

      await act(async () => {
        await fireEvent.press(getByText('Cancel'));
      });

      expect(mockOnClose).toHaveBeenCalledTimes(1);
    });

    it('resets text input when cancel is pressed', async () => {
      const alertSpy = jest.spyOn(Alert, 'alert');
      const { getByText, getByPlaceholderText } = await renderModal();

      await flushEffects();

      await act(async () => {
        await fireEvent.changeText(getByPlaceholderText('close'), 'close');
      });

      await act(async () => {
        await fireEvent.press(getByText('Cancel'));
      });

      // After cancel, text was reset so confirm should not trigger alert
      await act(async () => {
        await fireEvent.press(getByText('Confirm'));
      });

      expect(alertSpy).not.toHaveBeenCalled();
      alertSpy.mockRestore();
    });
  });

  describe('confirm flow', () => {
    it('shows final alert without closing modal first', async () => {
      const alertSpy = jest.spyOn(Alert, 'alert');
      const { getByText, getByPlaceholderText } = await renderModal();

      await flushEffects();

      await act(async () => {
        await fireEvent.changeText(getByPlaceholderText('close'), 'close');
      });

      await act(async () => {
        await fireEvent.press(getByText('Confirm'));
      });

      expect(mockOnClose).not.toHaveBeenCalled();
      expect(alertSpy).toHaveBeenCalledTimes(1);
      alertSpy.mockRestore();
    });

    it('shows final confirmation alert with correct content', async () => {
      const alertSpy = jest.spyOn(Alert, 'alert');
      const { getByText, getByPlaceholderText } = await renderModal();

      await flushEffects();

      await act(async () => {
        await fireEvent.changeText(getByPlaceholderText('close'), 'close');
      });

      await act(async () => {
        await fireEvent.press(getByText('Confirm'));
      });

      expect(alertSpy).toHaveBeenCalledWith(
        'Final Confirmation',
        'Are you sure you want to close your card account? This cannot be undone.',
        [{ text: 'Cancel' }, { text: 'OK', onPress: expect.any(Function) }],
      );
      alertSpy.mockRestore();
    });

    it('calls onCloseCard without closing modal when OK is pressed in alert', async () => {
      const alertSpy = jest.spyOn(Alert, 'alert');
      const { getByText, getByPlaceholderText } = await renderModal();

      await flushEffects();

      await act(async () => {
        await fireEvent.changeText(getByPlaceholderText('close'), 'close');
      });

      await act(async () => {
        await fireEvent.press(getByText('Confirm'));
      });

      const okButton = alertSpy.mock.calls[0][2]?.[1];
      expect(okButton?.onPress).toBeDefined();
      await act(async () => {
        okButton?.onPress?.();
      });

      expect(mockOnCloseCard).toHaveBeenCalledTimes(1);
      expect(mockOnClose).not.toHaveBeenCalled();
      alertSpy.mockRestore();
    });

    it('does not call onCloseCard without pressing OK in alert', async () => {
      jest.spyOn(Alert, 'alert');
      const { getByText, getByPlaceholderText } = await renderModal();

      await flushEffects();

      await act(async () => {
        await fireEvent.changeText(getByPlaceholderText('close'), 'close');
      });

      await act(async () => {
        await fireEvent.press(getByText('Confirm'));
      });

      expect(mockOnCloseCard).not.toHaveBeenCalled();
    });

    it('keeps modal open after OK is pressed so user can retry on failure', async () => {
      const alertSpy = jest.spyOn(Alert, 'alert');
      const { getByText, getByPlaceholderText } = await renderModal();

      await flushEffects();

      await act(async () => {
        await fireEvent.changeText(getByPlaceholderText('close'), 'close');
      });

      await act(async () => {
        await fireEvent.press(getByText('Confirm'));
      });

      const okButton = alertSpy.mock.calls[0][2]?.[1];
      expect(okButton?.onPress).toBeDefined();
      await act(async () => {
        okButton?.onPress?.();
      });

      // Modal stays open — text is preserved so user can retry
      expect(mockOnClose).not.toHaveBeenCalled();
      alertSpy.mockRestore();
    });
  });
});
