import { loadLocale } from '@app/i18n/i18n-util.sync';
import { CardChangePinScreen } from '@app/screens/card-screen/pin-screens/card-change-pin-screen';
import { StackActions, type StackNavigationState, StackRouter } from '@react-navigation/native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { flushEffects } from '../../../../__tests__/helpers/flush-effects';
import { ContextForScreen } from '../../../../__tests__/screens/helper';

const mockNavigate = jest.fn();
const mockGoBack = jest.fn();
const mockAddListener = jest.fn();
const mockDispatch = jest.fn();

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({
    navigate: mockNavigate,
    goBack: mockGoBack,
    addListener: mockAddListener,
    dispatch: mockDispatch,
    getState: () => ({ key: 'stack-key' }),
  }),
  useRoute: () => ({ key: 'change-pin-key', name: 'cardChangePinScreen' }),
}));

jest.mock('@app/utils/toast', () => ({
  toastShow: jest.fn(),
}));

const mockUseLocalAuthGate = jest.fn().mockReturnValue(true);
const mockAuthFailureHandler = jest.fn();
jest.mock('@app/hooks/use-local-auth-gate', () => ({
  useLocalAuthGate: (...args: unknown[]) => mockUseLocalAuthGate(...args),
  useAuthGateFailureHandler: () => mockAuthFailureHandler,
}));

const mockUpdatePin = jest.fn().mockResolvedValue(true);
jest.mock('@app/screens/card-screen/pin-screens/hooks/use-card-pin-update', () => ({
  useCardPinUpdate: () => ({ updatePin: mockUpdatePin, loading: false }),
}));

import { toastShow } from '@app/utils/toast';

/** A pop that names Change PIN itself, so it never closes a screen on top of it. */
const closesChangePin = {
  ...StackActions.pop(1),
  source: 'change-pin-key',
  target: 'stack-key',
};

describe('CardChangePinScreen', () => {
  beforeEach(() => {
    loadLocale('en');
    jest.clearAllMocks();
    mockNavigate.mockClear();
    mockGoBack.mockClear();
    mockAddListener.mockReturnValue(jest.fn());
    mockUseLocalAuthGate.mockReturnValue(true);
    mockUpdatePin.mockResolvedValue(true);
  });

  afterEach(async () => {
    await flushEffects();
  });

  describe('local auth gate', () => {
    it('does not render when the gate has not authenticated', async () => {
      mockUseLocalAuthGate.mockReturnValue(false);

      const { queryByText } = await render(
        <ContextForScreen>
          <CardChangePinScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      expect(queryByText('Enter new PIN')).toBeNull();
      expect(queryByText('New PIN')).toBeNull();
    });

    it('calls useLocalAuthGate with required true', async () => {
      await render(
        <ContextForScreen>
          <CardChangePinScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      expect(mockUseLocalAuthGate).toHaveBeenCalledWith(
        expect.objectContaining({ required: true }),
      );
    });

    it("wires the shared failure handler as the gate's onFailure", async () => {
      await render(
        <ContextForScreen>
          <CardChangePinScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      expect(mockUseLocalAuthGate).toHaveBeenCalledWith(
        expect.objectContaining({ onFailure: mockAuthFailureHandler }),
      );
    });
  });

  describe('gate failure', () => {
    it('hands the failure to the shared handler, which explains and bounces', async () => {
      mockUseLocalAuthGate.mockReturnValue(false);

      await render(
        <ContextForScreen>
          <CardChangePinScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      const { description, onFailure } = mockUseLocalAuthGate.mock.calls[0][0] as {
        description: string;
        onFailure: (reason: string) => void;
      };
      expect(description).toBe('Verify your identity to change PIN');

      await act(() => {
        onFailure('unavailable');
      });

      expect(mockAuthFailureHandler).toHaveBeenCalledWith('unavailable');
      expect(toastShow).not.toHaveBeenCalled();
      expect(mockGoBack).not.toHaveBeenCalled();
    });
  });

  describe('rendering', () => {
    it('renders without crashing', async () => {
      const { toJSON } = await render(
        <ContextForScreen>
          <CardChangePinScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      expect(toJSON()).toBeTruthy();
    });

    it('displays enter new pin title on first step', async () => {
      const { getByText } = await render(
        <ContextForScreen>
          <CardChangePinScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      expect(getByText('Enter new PIN')).toBeTruthy();
    });

    it('displays enter new pin subtitle on first step', async () => {
      const { getByText } = await render(
        <ContextForScreen>
          <CardChangePinScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      expect(getByText('Please enter your new 4-digit PIN.')).toBeTruthy();
    });
  });

  describe('steps progress bar', () => {
    /** Device authentication stands in for the current PIN until blink-card can check
     *  it, so the design's three steps show and the member starts on the new PIN. */
    it('displays the current PIN, new PIN and confirm steps', async () => {
      const { getByText } = await render(
        <ContextForScreen>
          <CardChangePinScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      expect(getByText('Current PIN')).toBeTruthy();
      expect(getByText('New PIN')).toBeTruthy();
      expect(getByText('Confirm')).toBeTruthy();
      expect(getByText('Enter new PIN')).toBeTruthy();
    });
  });

  describe('keypad', () => {
    it('displays numeric keypad', async () => {
      const { getByTestId } = await render(
        <ContextForScreen>
          <CardChangePinScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      expect(getByTestId('NumericKey-1')).toBeTruthy();
      expect(getByTestId('NumericKey-2')).toBeTruthy();
      expect(getByTestId('NumericKey-3')).toBeTruthy();
    });
  });

  describe('new pin flow', () => {
    it('advances to confirm step after entering new PIN', async () => {
      const { getByTestId, getByText } = await render(
        <ContextForScreen>
          <CardChangePinScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      await fireEvent.press(getByTestId('NumericKey-5'));
      await fireEvent.press(getByTestId('NumericKey-8'));
      await fireEvent.press(getByTestId('NumericKey-2'));

      await act(async () => {
        await fireEvent.press(getByTestId('NumericKey-9'));
      });

      expect(getByText('Confirm new PIN')).toBeTruthy();
    });

    it('shows confirm subtitle after entering new PIN', async () => {
      const { getByTestId, getByText } = await render(
        <ContextForScreen>
          <CardChangePinScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      await fireEvent.press(getByTestId('NumericKey-5'));
      await fireEvent.press(getByTestId('NumericKey-8'));
      await fireEvent.press(getByTestId('NumericKey-2'));

      await act(async () => {
        await fireEvent.press(getByTestId('NumericKey-9'));
      });

      expect(getByText('Please re-enter your new 4-digit PIN to continue.')).toBeTruthy();
    });
  });

  describe('weak PIN validation', () => {
    it('shows weak PIN error on new PIN step', async () => {
      const { getByTestId, getByText } = await render(
        <ContextForScreen>
          <CardChangePinScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      await fireEvent.press(getByTestId('NumericKey-5'));
      await fireEvent.press(getByTestId('NumericKey-6'));
      await fireEvent.press(getByTestId('NumericKey-7'));

      await act(async () => {
        await fireEvent.press(getByTestId('NumericKey-8'));
      });

      expect(
        getByText('This PIN is too easy to guess. Please choose a stronger PIN.'),
      ).toBeTruthy();
    });
  });

  describe('pin confirmation', () => {
    it('shows error when PINs do not match', async () => {
      const { getByTestId, getByText } = await render(
        <ContextForScreen>
          <CardChangePinScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      await fireEvent.press(getByTestId('NumericKey-5'));
      await fireEvent.press(getByTestId('NumericKey-8'));
      await fireEvent.press(getByTestId('NumericKey-2'));

      await act(async () => {
        await fireEvent.press(getByTestId('NumericKey-9'));
      });

      await fireEvent.press(getByTestId('NumericKey-9'));
      await fireEvent.press(getByTestId('NumericKey-0'));
      await fireEvent.press(getByTestId('NumericKey-1'));

      await act(async () => {
        await fireEvent.press(getByTestId('NumericKey-2'));
      });

      expect(
        getByText('PINs do not match. Re-enter to confirm or go back to change your PIN.'),
      ).toBeTruthy();
    });

    it('shows confirm button when PINs match', async () => {
      const { getByTestId, getAllByText } = await render(
        <ContextForScreen>
          <CardChangePinScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      await fireEvent.press(getByTestId('NumericKey-5'));
      await fireEvent.press(getByTestId('NumericKey-8'));
      await fireEvent.press(getByTestId('NumericKey-2'));

      await act(async () => {
        await fireEvent.press(getByTestId('NumericKey-9'));
      });

      await fireEvent.press(getByTestId('NumericKey-5'));
      await fireEvent.press(getByTestId('NumericKey-8'));
      await fireEvent.press(getByTestId('NumericKey-2'));

      await act(async () => {
        await fireEvent.press(getByTestId('NumericKey-9'));
      });

      const confirmElements = getAllByText('Confirm');
      expect(confirmElements.length).toBeGreaterThanOrEqual(2);
    });
  });

  describe('completion flow', () => {
    it('closes only itself, back to the screen that opened it, when confirm is pressed', async () => {
      const { getByTestId, getAllByText } = await render(
        <ContextForScreen>
          <CardChangePinScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      await fireEvent.press(getByTestId('NumericKey-5'));
      await fireEvent.press(getByTestId('NumericKey-8'));
      await fireEvent.press(getByTestId('NumericKey-2'));

      await act(async () => {
        await fireEvent.press(getByTestId('NumericKey-9'));
      });

      await fireEvent.press(getByTestId('NumericKey-5'));
      await fireEvent.press(getByTestId('NumericKey-8'));
      await fireEvent.press(getByTestId('NumericKey-2'));

      await act(async () => {
        await fireEvent.press(getByTestId('NumericKey-9'));
      });

      const confirmButtons = getAllByText('Confirm');
      await act(async () => {
        await fireEvent.press(confirmButtons[confirmButtons.length - 1]);
      });

      expect(mockUpdatePin).toHaveBeenCalled();
      expect(mockDispatch).toHaveBeenCalledTimes(1);
      expect(mockDispatch).toHaveBeenCalledWith(closesChangePin);
      expect(mockGoBack).not.toHaveBeenCalled();
      expect(mockNavigate).not.toHaveBeenCalled();
    });

    describe('closing after the PIN changed', () => {
      const changePin = async () => {
        const { getByTestId, getAllByText } = await render(
          <ContextForScreen>
            <CardChangePinScreen />
          </ContextForScreen>,
        );
        await flushEffects();

        for (const digit of [5, 8, 2, 9, 5, 8, 2, 9]) {
          await fireEvent.press(getByTestId(`NumericKey-${digit}`));
        }
        const confirmButtons = getAllByText('Confirm');
        await act(async () => {
          await fireEvent.press(confirmButtons[confirmButtons.length - 1]);
        });
      };

      const routesAfterClosing = (names: string[]) => {
        const routes = names.map((name) => ({
          key: name === 'cardChangePinScreen' ? 'change-pin-key' : `${name}-key`,
          name,
        }));
        const stack = {
          type: 'stack',
          key: 'stack-key',
          index: routes.length - 1,
          routeNames: names,
          routes,
          preloadedRoutes: [],
          stale: false,
        } as unknown as StackNavigationState<Record<string, undefined>>;
        const options = { routeNames: names, routeParamList: {}, routeGetIdList: {} };
        const next = StackRouter({}).getStateForAction(
          stack,
          mockDispatch.mock.calls[0][0],
          options,
        );
        return (next ?? stack).routes.map(({ name }) => name);
      };

      it('returns to the screen that opened it', async () => {
        await changePin();

        expect(routesAfterClosing(['security', 'cardChangePinScreen'])).toEqual(['security']);
        expect(routesAfterClosing(['cardSettingsScreen', 'cardChangePinScreen'])).toEqual([
          'cardSettingsScreen',
        ]);
      });

      it('leaves the app lock in place when the answer lands behind it', async () => {
        await changePin();

        expect(
          routesAfterClosing(['security', 'cardChangePinScreen', 'authenticationCheck']),
        ).toEqual(['security', 'authenticationCheck']);
      });

      it('closes nothing when the member already left', async () => {
        await changePin();

        expect(routesAfterClosing(['Primary', 'security'])).toEqual(['Primary', 'security']);
      });

      it('is let through instead of stepping back to the new PIN', async () => {
        const preventDefault = jest.fn();
        mockDispatch.mockImplementationOnce(() => {
          const calls = mockAddListener.mock.calls;
          calls[calls.length - 1][1]({ preventDefault });
        });

        await changePin();

        expect(mockDispatch).toHaveBeenCalledTimes(1);
        expect(preventDefault).not.toHaveBeenCalled();
      });
    });

    it('does not navigate when mutation fails', async () => {
      mockUpdatePin.mockResolvedValue(false);

      const { getByTestId, getAllByText } = await render(
        <ContextForScreen>
          <CardChangePinScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      await fireEvent.press(getByTestId('NumericKey-5'));
      await fireEvent.press(getByTestId('NumericKey-8'));
      await fireEvent.press(getByTestId('NumericKey-2'));

      await act(async () => {
        await fireEvent.press(getByTestId('NumericKey-9'));
      });

      await fireEvent.press(getByTestId('NumericKey-5'));
      await fireEvent.press(getByTestId('NumericKey-8'));
      await fireEvent.press(getByTestId('NumericKey-2'));

      await act(async () => {
        await fireEvent.press(getByTestId('NumericKey-9'));
      });

      const confirmButtons = getAllByText('Confirm');
      await act(async () => {
        await fireEvent.press(confirmButtons[confirmButtons.length - 1]);
      });

      expect(mockUpdatePin).toHaveBeenCalled();
      expect(mockDispatch).not.toHaveBeenCalled();
      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('shows success toast when PIN is changed', async () => {
      const { getByTestId, getAllByText } = await render(
        <ContextForScreen>
          <CardChangePinScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      await fireEvent.press(getByTestId('NumericKey-5'));
      await fireEvent.press(getByTestId('NumericKey-8'));
      await fireEvent.press(getByTestId('NumericKey-2'));

      await act(async () => {
        await fireEvent.press(getByTestId('NumericKey-9'));
      });

      await fireEvent.press(getByTestId('NumericKey-5'));
      await fireEvent.press(getByTestId('NumericKey-8'));
      await fireEvent.press(getByTestId('NumericKey-2'));

      await act(async () => {
        await fireEvent.press(getByTestId('NumericKey-9'));
      });

      const confirmButtons = getAllByText('Confirm');
      await act(async () => {
        await fireEvent.press(confirmButtons[confirmButtons.length - 1]);
      });

      expect(toastShow).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'success',
        }),
      );
    });
  });

  describe('complete user flow', () => {
    it('allows user to change PIN successfully', async () => {
      const { getByTestId, getByText, getAllByText } = await render(
        <ContextForScreen>
          <CardChangePinScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      expect(getByText('Enter new PIN')).toBeTruthy();
      expect(getByText('New PIN')).toBeTruthy();

      await fireEvent.press(getByTestId('NumericKey-7'));
      await fireEvent.press(getByTestId('NumericKey-1'));
      await fireEvent.press(getByTestId('NumericKey-9'));

      await act(async () => {
        await fireEvent.press(getByTestId('NumericKey-3'));
      });

      expect(getByText('Confirm new PIN')).toBeTruthy();

      await fireEvent.press(getByTestId('NumericKey-7'));
      await fireEvent.press(getByTestId('NumericKey-1'));
      await fireEvent.press(getByTestId('NumericKey-9'));

      await act(async () => {
        await fireEvent.press(getByTestId('NumericKey-3'));
      });

      const confirmButtons = getAllByText('Confirm');
      await act(async () => {
        await fireEvent.press(confirmButtons[confirmButtons.length - 1]);
      });

      expect(mockDispatch).toHaveBeenCalledTimes(1);
      expect(mockDispatch).toHaveBeenCalledWith(closesChangePin);
      expect(mockGoBack).not.toHaveBeenCalled();
      expect(mockNavigate).not.toHaveBeenCalled();
      expect(toastShow).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'success',
        }),
      );
    });
  });
});
