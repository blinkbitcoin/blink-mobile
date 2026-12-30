import { CardActivationStep } from '@app/graphql/generated';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import { CardCreatePinScreen } from '@app/screens/card-screen/pin-screens/card-create-pin-screen';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import React from 'react';
import { flushEffects } from '../../../../__tests__/helpers/flush-effects';
import { ContextForScreen } from '../../../../__tests__/screens/helper';

const mockNavigate = jest.fn();
const mockAddListener = jest.fn();

/** The button is composite, so it is wrapped in a host element that carries the props the
 *  screen hands it; the real button still renders inside. */
jest.mock('@app/components/atomic/blink-primary-button', () => {
  const ReactActual = jest.requireActual<typeof import('react')>('react');
  const actual = jest.requireActual('@app/components/atomic/blink-primary-button');
  return {
    ...actual,
    BlinkPrimaryButton: (props: Record<string, unknown>) =>
      ReactActual.createElement(
        'View',
        { testID: 'mock-blink-primary-button', componentProps: props },
        ReactActual.createElement(actual.BlinkPrimaryButton, props),
      ),
  };
});

/** Props the screen handed its primary button, read off its host stand-in. */
const primaryButtonProps = () =>
  screen.getByTestId('mock-blink-primary-button').props.componentProps;

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({
    navigate: mockNavigate,
    addListener: mockAddListener,
  }),
}));

jest.mock('@app/utils/toast', () => ({
  toastShow: jest.fn(),
}));

const mockUpdatePin = jest.fn().mockResolvedValue(true);
jest.mock('@app/screens/card-screen/pin-screens/hooks/use-card-pin-update', () => ({
  useCardPinUpdate: () => ({ updatePin: mockUpdatePin, loading: false }),
}));

const mockMoveOn = jest.fn();
const mockUseCardActivation = jest.fn();
jest.mock('@app/hooks/use-card-activation', () => ({
  useCardActivation: (options: Record<string, unknown>) => mockUseCardActivation(options),
}));

import { toastShow } from '@app/utils/toast';

const enterMatchingPins = async () => {
  for (let entry = 0; entry < 2; entry += 1) {
    await fireEvent.press(screen.getByTestId('NumericKey-5'));
    await fireEvent.press(screen.getByTestId('NumericKey-8'));
    await fireEvent.press(screen.getByTestId('NumericKey-2'));
    await act(async () => {
      await fireEvent.press(screen.getByTestId('NumericKey-9'));
    });
  }
};

describe('CardCreatePinScreen', () => {
  beforeEach(() => {
    loadLocale('en');
    jest.clearAllMocks();
    mockNavigate.mockClear();
    mockAddListener.mockReturnValue(jest.fn());
    mockUpdatePin.mockResolvedValue(true);
    mockMoveOn.mockResolvedValue(undefined);
    mockUseCardActivation.mockReturnValue({ moveOn: mockMoveOn });
  });

  afterEach(async () => {
    await flushEffects();
  });

  describe('rendering', () => {
    it('renders without crashing', async () => {
      const { toJSON } = await render(
        <ContextForScreen>
          <CardCreatePinScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      expect(toJSON()).toBeTruthy();
    });

    it('displays set pin title on first step', async () => {
      const { getByText } = await render(
        <ContextForScreen>
          <CardCreatePinScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      expect(getByText('Enter your PIN')).toBeTruthy();
    });

    it('displays set pin subtitle on first step', async () => {
      const { getByText } = await render(
        <ContextForScreen>
          <CardCreatePinScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      expect(getByText('Please enter a 4-digit PIN to continue.')).toBeTruthy();
    });
  });

  describe('steps progress bar', () => {
    it('displays two steps', async () => {
      const { getByText } = await render(
        <ContextForScreen>
          <CardCreatePinScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      expect(getByText('Set PIN')).toBeTruthy();
      expect(getByText('Confirm')).toBeTruthy();
    });
  });

  describe('keypad', () => {
    it('displays numeric keypad', async () => {
      const { getByTestId } = await render(
        <ContextForScreen>
          <CardCreatePinScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      expect(getByTestId('NumericKey-1')).toBeTruthy();
      expect(getByTestId('NumericKey-2')).toBeTruthy();
      expect(getByTestId('NumericKey-3')).toBeTruthy();
    });
  });

  describe('pin entry flow', () => {
    it('advances to confirm step after entering 4-digit PIN', async () => {
      const { getByTestId, getByText } = await render(
        <ContextForScreen>
          <CardCreatePinScreen />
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

    it('shows confirm subtitle after advancing to step 2', async () => {
      const { getByTestId, getByText } = await render(
        <ContextForScreen>
          <CardCreatePinScreen />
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

    it('shows error when PINs do not match', async () => {
      const { getByTestId, getByText } = await render(
        <ContextForScreen>
          <CardCreatePinScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      await fireEvent.press(getByTestId('NumericKey-5'));
      await fireEvent.press(getByTestId('NumericKey-8'));
      await fireEvent.press(getByTestId('NumericKey-2'));

      await act(async () => {
        await fireEvent.press(getByTestId('NumericKey-9'));
      });

      await fireEvent.press(getByTestId('NumericKey-7'));
      await fireEvent.press(getByTestId('NumericKey-1'));
      await fireEvent.press(getByTestId('NumericKey-9'));

      await act(async () => {
        await fireEvent.press(getByTestId('NumericKey-3'));
      });

      expect(
        getByText('PINs do not match. Re-enter to confirm or go back to change your PIN.'),
      ).toBeTruthy();
    });

    it('shows confirm button when PINs match', async () => {
      const { getByTestId, getAllByText } = await render(
        <ContextForScreen>
          <CardCreatePinScreen />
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

  describe('weak PIN validation', () => {
    it('shows weak PIN error for sequential PIN', async () => {
      const { getByTestId, getByText } = await render(
        <ContextForScreen>
          <CardCreatePinScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      await fireEvent.press(getByTestId('NumericKey-1'));
      await fireEvent.press(getByTestId('NumericKey-2'));
      await fireEvent.press(getByTestId('NumericKey-3'));

      await act(async () => {
        await fireEvent.press(getByTestId('NumericKey-4'));
      });

      expect(
        getByText('This PIN is too easy to guess. Please choose a stronger PIN.'),
      ).toBeTruthy();
    });

    it('shows weak PIN error for repeated PIN', async () => {
      const { getByTestId, getByText } = await render(
        <ContextForScreen>
          <CardCreatePinScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      await fireEvent.press(getByTestId('NumericKey-0'));
      await fireEvent.press(getByTestId('NumericKey-0'));
      await fireEvent.press(getByTestId('NumericKey-0'));

      await act(async () => {
        await fireEvent.press(getByTestId('NumericKey-0'));
      });

      expect(
        getByText('This PIN is too easy to guess. Please choose a stronger PIN.'),
      ).toBeTruthy();
    });

    it('allows strong PIN and advances to confirm step', async () => {
      const { getByTestId, getByText } = await render(
        <ContextForScreen>
          <CardCreatePinScreen />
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
  });

  describe('completion flow', () => {
    it('stands for the PIN step of the card activation', async () => {
      await render(
        <ContextForScreen>
          <CardCreatePinScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      expect(mockUseCardActivation).toHaveBeenCalledWith({ step: CardActivationStep.Pin });
    });

    it('moves on from the PIN step, back to the card settings outside the activation', async () => {
      const { getByTestId, getAllByText } = await render(
        <ContextForScreen>
          <CardCreatePinScreen />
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
      expect(mockMoveOn).toHaveBeenCalledWith(
        CardActivationStep.Pin,
        { isPinSet: true },
        { outsideFlow: 'cardSettingsScreen' },
      );
      expect(mockNavigate).not.toHaveBeenCalled();
      expect(toastShow).toHaveBeenCalledWith(expect.objectContaining({ type: 'success' }));
    });

    it('shows success toast when PIN is created', async () => {
      const { getByTestId, getAllByText } = await render(
        <ContextForScreen>
          <CardCreatePinScreen />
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

    it('does not navigate when mutation fails', async () => {
      mockUpdatePin.mockResolvedValue(false);

      const { getByTestId, getAllByText } = await render(
        <ContextForScreen>
          <CardCreatePinScreen />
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
      expect(mockMoveOn).not.toHaveBeenCalled();
      expect(mockNavigate).not.toHaveBeenCalled();
    });
  });

  describe('one PIN at a time', () => {
    it('keeps Confirm busy and sets the PIN once while the member moves on', async () => {
      let finishMoveOn: () => void = () => undefined;
      mockMoveOn.mockImplementation(
        () =>
          new Promise<void>((resolve) => {
            finishMoveOn = resolve;
          }),
      );
      await render(
        <ContextForScreen>
          <CardCreatePinScreen />
        </ContextForScreen>,
      );
      await flushEffects();
      await enterMatchingPins();

      await act(async () => {
        primaryButtonProps().onPress();
      });

      expect(mockMoveOn).toHaveBeenCalledTimes(1);
      expect(primaryButtonProps().loading).toBe(true);

      await act(async () => {
        primaryButtonProps().onPress();
      });

      expect(mockUpdatePin).toHaveBeenCalledTimes(1);
      expect(mockMoveOn).toHaveBeenCalledTimes(1);

      await act(async () => {
        finishMoveOn();
      });
    });

    /** Moving on is held while something covers the screen. */
    it('only moves on when the member confirms again after the PIN was set', async () => {
      await render(
        <ContextForScreen>
          <CardCreatePinScreen />
        </ContextForScreen>,
      );
      await flushEffects();
      await enterMatchingPins();

      await act(async () => {
        primaryButtonProps().onPress();
      });
      await act(async () => {
        primaryButtonProps().onPress();
      });

      expect(mockUpdatePin).toHaveBeenCalledTimes(1);
      expect(mockMoveOn).toHaveBeenCalledTimes(2);
      expect(toastShow).toHaveBeenCalledTimes(1);
    });

    it('lets the member confirm again after the PIN failed to set', async () => {
      mockUpdatePin.mockResolvedValueOnce(false);
      await render(
        <ContextForScreen>
          <CardCreatePinScreen />
        </ContextForScreen>,
      );
      await flushEffects();
      await enterMatchingPins();

      await act(async () => {
        primaryButtonProps().onPress();
      });

      expect(mockMoveOn).not.toHaveBeenCalled();
      expect(primaryButtonProps().loading).toBe(false);

      await act(async () => {
        primaryButtonProps().onPress();
      });

      expect(mockUpdatePin).toHaveBeenCalledTimes(2);
      expect(mockMoveOn).toHaveBeenCalledTimes(1);
    });
  });

  describe('error clearing', () => {
    it('clears error when user starts entering new PIN', async () => {
      const { getByTestId, getByText, queryByText } = await render(
        <ContextForScreen>
          <CardCreatePinScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      await fireEvent.press(getByTestId('NumericKey-5'));
      await fireEvent.press(getByTestId('NumericKey-8'));
      await fireEvent.press(getByTestId('NumericKey-2'));

      await act(async () => {
        await fireEvent.press(getByTestId('NumericKey-9'));
      });

      await fireEvent.press(getByTestId('NumericKey-7'));
      await fireEvent.press(getByTestId('NumericKey-1'));
      await fireEvent.press(getByTestId('NumericKey-9'));

      await act(async () => {
        await fireEvent.press(getByTestId('NumericKey-3'));
      });

      expect(
        getByText('PINs do not match. Re-enter to confirm or go back to change your PIN.'),
      ).toBeTruthy();

      await act(async () => {
        await fireEvent.press(getByTestId('NumericKey-1'));
      });

      expect(
        queryByText('PINs do not match. Re-enter to confirm or go back to change your PIN.'),
      ).toBeNull();
    });
  });

  describe('complete user flow', () => {
    it('allows user to create PIN successfully', async () => {
      const { getByTestId, getByText, getAllByText } = await render(
        <ContextForScreen>
          <CardCreatePinScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      expect(getByText('Enter your PIN')).toBeTruthy();
      expect(getByText('Set PIN')).toBeTruthy();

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

      expect(mockUpdatePin).toHaveBeenCalled();
      expect(mockMoveOn).toHaveBeenCalledWith(
        CardActivationStep.Pin,
        { isPinSet: true },
        { outsideFlow: 'cardSettingsScreen' },
      );
      expect(toastShow).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'success',
        }),
      );
    });
  });
});
