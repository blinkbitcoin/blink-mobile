import { useHomeOnBackAfterSend } from '@app/screens/send-bitcoin-screen/hooks/use-home-on-back-after-send';
import { useNavigation } from '@react-navigation/native';
import { act, renderHook } from '@testing-library/react-native';
import { useEffect } from 'react';

type BeforeRemove = (event: {
  data: { action: { type: string } };
  preventDefault: () => void;
}) => void;

const mockDispatch = jest.fn();
const mockSetOptions = jest.fn();
const mockListeners: BeforeRemove[] = [];

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({
    dispatch: mockDispatch,
    setOptions: mockSetOptions,
    addListener: (_: string, listener: BeforeRemove) => {
      mockListeners.push(listener);
      return () => mockListeners.splice(mockListeners.indexOf(listener), 1);
    },
  }),
}));

const BACKWARD_ACTIONS = ['GO_BACK', 'POP'];

const remove = (type: string) => {
  const preventDefault = jest.fn();
  for (const listener of mockListeners) listener({ data: { action: { type } }, preventDefault });
  return preventDefault;
};

describe('useHomeOnBackAfterSend', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockListeners.length = 0;
  });

  it('leaves back and the swipe alone before any send', async () => {
    await renderHook(() => useHomeOnBackAfterSend(false));

    expect(remove('GO_BACK')).not.toHaveBeenCalled();
    expect(mockSetOptions).not.toHaveBeenCalled();
  });

  BACKWARD_ACTIONS.forEach((type) => {
    it(`sends ${type} Home after a send, never back to a screen that can pay again`, async () => {
      await renderHook(() => useHomeOnBackAfterSend(true));

      expect(remove(type)).toHaveBeenCalled();
      expect(mockDispatch).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'POP_TO',
          payload: expect.objectContaining({
            name: 'Primary',
            params: { screen: 'Home' },
          }),
        }),
      );
      expect(mockSetOptions).toHaveBeenCalledWith({ gestureEnabled: false });
    });
  });

  it("lets the reset to the completed screen and the sheet's exits through", async () => {
    await renderHook(() => useHomeOnBackAfterSend(true));

    for (const type of ['RESET', 'POP_TO', 'POP_TO_TOP']) {
      expect(remove(type)).not.toHaveBeenCalled();
    }
    expect(mockDispatch).not.toHaveBeenCalled();
  });

  it('takes over back from the first attempt on', async () => {
    const { rerender } = await renderHook(
      ({ hasAttemptedSend }: { hasAttemptedSend: boolean }) =>
        useHomeOnBackAfterSend(hasAttemptedSend),
      { initialProps: { hasAttemptedSend: false } },
    );
    expect(remove('GO_BACK')).not.toHaveBeenCalled();

    await rerender({ hasAttemptedSend: true });

    expect(remove('GO_BACK')).toHaveBeenCalled();
  });

  it('gives back and the swipe back when an attempt that went nowhere is forgotten', async () => {
    const { rerender } = await renderHook(
      ({ hasAttemptedSend }: { hasAttemptedSend: boolean }) =>
        useHomeOnBackAfterSend(hasAttemptedSend),
      { initialProps: { hasAttemptedSend: true } },
    );
    expect(mockSetOptions).toHaveBeenLastCalledWith({ gestureEnabled: false });

    await rerender({ hasAttemptedSend: false });

    expect(remove('GO_BACK')).not.toHaveBeenCalled();
    expect(mockDispatch).not.toHaveBeenCalled();
    expect(mockSetOptions).toHaveBeenLastCalledWith({ gestureEnabled: true });
  });

  it("leaves the swipe off when Sent's hold takes over in the same commit", async () => {
    /** Sent's hold as the screen wires it: declared first, taking the swipe once settled. */
    const useReviewHolds = (isSettled: boolean) => {
      const navigation = useNavigation();
      useEffect(() => {
        if (isSettled) navigation.setOptions({ gestureEnabled: false });
      }, [isSettled, navigation]);
      useHomeOnBackAfterSend(!isSettled);
    };
    const { rerender } = await renderHook(
      ({ isSettled }: { isSettled: boolean }) => useReviewHolds(isSettled),
      { initialProps: { isSettled: false } },
    );

    await rerender({ isSettled: true });
    await act(async () => {
      await new Promise((resolve) => {
        setTimeout(resolve, 20);
      });
    });

    expect(mockSetOptions).toHaveBeenCalledWith({ gestureEnabled: true });
    expect(mockSetOptions).toHaveBeenLastCalledWith({ gestureEnabled: false });
  });
});
