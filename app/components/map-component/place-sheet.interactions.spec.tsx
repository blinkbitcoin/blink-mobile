import type { BtcMapPlace, BtcMapPlaceDetails } from '@app/btcmap';
import { useBtcMapPlaceDetails } from '@app/btcmap/use-place-details';
import { PlaceSheet } from '@app/components/map-component/place-sheet';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import { recordAppError } from '@app/utils/error-reporting';
import { openExternalUrl } from '@app/utils/external';
import { toastShow } from '@app/utils/toast';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import React from 'react';
import { Linking, Platform, Share, StyleSheet } from 'react-native';
import { getAnimatedStyle as getAnimatedStyleUntyped } from 'react-native-reanimated';
import type { TestInstance as ReactTestInstance } from 'test-renderer';

import { ContextForScreen } from '../../../__tests__/screens/helper';

jest.mock('@app/btcmap/use-place-details', () => ({
  useBtcMapPlaceDetails: jest.fn(),
}));

jest.mock('@app/utils/external', () => ({ openExternalUrl: jest.fn() }));

jest.mock('@app/utils/toast', () => ({ toastShow: jest.fn() }));

jest.mock('@app/utils/error-reporting', () => ({
  ...jest.requireActual('@app/utils/error-reporting'),
  recordAppError: jest.fn(),
}));

jest.mock('react-native-safe-area-context', () => ({
  ...jest.requireActual('react-native-safe-area-context'),
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

/** Records the props the sheet hands GestureDetector, which still renders. */
const mockGestureDetectorProps = jest.fn();
jest.mock('react-native-gesture-handler', () => {
  const ReactActual = jest.requireActual<typeof import('react')>('react');
  const actual = jest.requireActual('react-native-gesture-handler');
  const GestureDetector = (props: Record<string, unknown>) => {
    mockGestureDetectorProps(props);
    return ReactActual.createElement(actual.GestureDetector, props);
  };
  return { ...actual, GestureDetector };
});

/** The pan handlers of the gesture the sheet last rendered its GestureDetector with. */
const currentPan = () => {
  const call = mockGestureDetectorProps.mock.lastCall;
  if (!call) throw new Error('GestureDetector was never rendered');
  return (call[0].gesture as { handlers: PanHandlers }).handlers;
};

// How far the list inside the sheet has been scrolled. The real hook reads it
// off the native scroll view, which never scrolls under Jest.
const mockScrollOffset = { value: 0 };
jest.mock('react-native-reanimated', () => {
  const actual = jest.requireActual('react-native-reanimated');
  return {
    ...actual,
    __esModule: true,
    default: actual.default,
    useScrollViewOffset: () => mockScrollOffset,
  };
});

const mockedUseDetails = useBtcMapPlaceDetails as jest.MockedFunction<typeof useBtcMapPlaceDetails>;
const mockedOpenExternal = openExternalUrl as jest.MockedFunction<typeof openExternalUrl>;
const mockedToastShow = toastShow as jest.MockedFunction<typeof toastShow>;
const mockedRecordAppError = recordAppError as jest.MockedFunction<typeof recordAppError>;

const PLACE: BtcMapPlace = {
  id: 42,
  latitude: 51.5072,
  longitude: -0.1276,
  icon: 'local_cafe',
};

const details = (overrides: Partial<BtcMapPlaceDetails> = {}): BtcMapPlaceDetails => ({
  id: 42,
  name: 'Satoshi Coffee',
  ...overrides,
});

const setDetails = (value: BtcMapPlaceDetails | null, extra = {}) =>
  mockedUseDetails.mockReturnValue({
    details: value,
    isLoading: false,
    hasError: false,
    retry: jest.fn(),
    ...extra,
  });

const BOTTOM_OVERHANG = 1;
const PEEK_Y = 24;
const PEEK_HEIGHT = 200;

const getAnimatedStyle = getAnimatedStyleUntyped as unknown as (component: ReactTestInstance) => {
  transform: { translateY: number }[];
};

const translateYOf = (sheet: ReactTestInstance) => getAnimatedStyle(sheet).transform[0].translateY;

/** Keeps one sheet mounted while the test switches its place from outside. */
const PlaceSwitchHarness = ({
  exposeSetPlace,
}: {
  exposeSetPlace: (set: (place: BtcMapPlace | null) => void) => void;
}) => {
  const [place, set] = React.useState<BtcMapPlace | null>(PLACE);
  React.useEffect(() => exposeSetPlace(set), [exposeSetPlace]);
  return <PlaceSheet place={place} onClose={jest.fn()} />;
};

type PanHandlers = {
  onBegin: () => void;
  onUpdate: (event: { translationY: number }) => void;
  onEnd: (event: { velocityY: number }) => void;
};

const renderSheet = async (props: Partial<React.ComponentProps<typeof PlaceSheet>> = {}) =>
  render(
    <ContextForScreen>
      <PlaceSheet place={PLACE} onClose={jest.fn()} {...props} />
    </ContextForScreen>,
  );

/** Renders the sheet, measures its peek and lets it come to rest there. */
const renderResting = async (onClose = jest.fn()) => {
  const view = await renderSheet({ onClose });
  const sheet = view.getByTestId('place-sheet');
  const sheetHeight = (StyleSheet.flatten(sheet.props.style).height as number) - BOTTOM_OVERHANG;

  await fireEvent(view.getByTestId('place-sheet-peek'), 'layout', {
    nativeEvent: { layout: { x: 0, y: PEEK_Y, width: 375, height: PEEK_HEIGHT } },
  });
  await settle();

  return {
    ...view,
    sheet,
    sheetHeight,
    peekOffset: sheetHeight - (PEEK_Y + PEEK_HEIGHT),
    pan: currentPan(),
  };
};

const settle = async () =>
  act(async () => {
    jest.advanceTimersByTime(3000);
  });

/** One whole drag: finger down, moved by `translationY`, let go at `velocityY`. */
const drag = async (pan: PanHandlers, translationY: number, velocityY = 0): Promise<void> => {
  await act(async () => {
    pan.onBegin();
    pan.onUpdate({ translationY });
    pan.onEnd({ velocityY });
  });
  await settle();
};

beforeEach(() => {
  jest.clearAllMocks();
  mockScrollOffset.value = 0;
  loadLocale('en');
  jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
  mockedOpenExternal.mockResolvedValue(undefined);
  setDetails(details());
});

describe('PlaceSheet dragging', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('follows the finger while it is held down', async () => {
    const { sheet, peekOffset, pan } = await renderResting();

    await act(async () => {
      pan.onBegin();
      pan.onUpdate({ translationY: 30 });
    });

    expect(translateYOf(sheet)).toBe(peekOffset + 30);
  });

  it("never drags the sheet's top edge above the top of the screen", async () => {
    const { sheet, peekOffset, pan } = await renderResting();

    await act(async () => {
      pan.onBegin();
      pan.onUpdate({ translationY: -(peekOffset + 500) });
    });

    expect(translateYOf(sheet)).toBe(0);
  });

  it('closes when dragged well past where it rests', async () => {
    const onClose = jest.fn();
    const { sheet, sheetHeight, pan } = await renderResting(onClose);

    await drag(pan, 200);

    expect(translateYOf(sheet)).toBe(sheetHeight);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('closes on a short downward flick, judged by where it was thrown', async () => {
    const onClose = jest.fn();
    const { pan } = await renderResting(onClose);

    // 10 dp of travel, but 1000 dp/s projects 150 dp further on.
    await drag(pan, 10, 1000);

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('does not report a close that a new drag interrupted', async () => {
    const onClose = jest.fn();
    const { pan } = await renderResting(onClose);

    await act(async () => {
      pan.onBegin();
      pan.onUpdate({ translationY: 200 });
      pan.onEnd({ velocityY: 0 });
    });
    // Caught again before the close animation has finished.
    await act(async () => {
      jest.advanceTimersByTime(50);
      pan.onBegin();
      pan.onUpdate({ translationY: 0 });
    });
    await settle();

    expect(onClose).not.toHaveBeenCalled();
  });

  it('springs back to rest after a small drag either way', async () => {
    const onClose = jest.fn();
    const { sheet, peekOffset, pan, getByTestId } = await renderResting(onClose);

    await drag(pan, 40);
    expect(translateYOf(sheet)).toBe(peekOffset);

    await drag(pan, -20);
    expect(translateYOf(sheet)).toBe(peekOffset);

    expect(onClose).not.toHaveBeenCalled();
    expect(getByTestId('place-sheet-scroll').props.scrollEnabled).toBe(false);
  });

  it('opens fully once dragged past halfway, and only then unlocks the list', async () => {
    const { sheet, peekOffset, pan, getByTestId } = await renderResting();

    await drag(pan, -peekOffset);

    expect(translateYOf(sheet)).toBe(0);
    expect(getByTestId('place-sheet-scroll').props.scrollEnabled).toBe(true);
  });

  it('leaves a fully open sheet alone when the drag is the list scrolling back up', async () => {
    const { sheet, peekOffset, pan } = await renderResting();
    await drag(pan, -peekOffset);

    mockScrollOffset.value = 120;
    await act(async () => {
      pan.onBegin();
      pan.onUpdate({ translationY: 60 });
    });

    expect(translateYOf(sheet)).toBe(0);
  });

  it('still pulls a fully open sheet down once the list is at its top', async () => {
    const { sheet, peekOffset, pan } = await renderResting();
    await drag(pan, -peekOffset);

    await act(async () => {
      pan.onBegin();
      pan.onUpdate({ translationY: 60 });
    });

    expect(translateYOf(sheet)).toBe(60);
  });

  it('lets an upward drag on a scrolled, fully open sheet through to the sheet', async () => {
    // Only a downward drag is the list's; upward there is nowhere for the sheet
    // to go, so it stays pinned at the top.
    const { sheet, peekOffset, pan } = await renderResting();
    await drag(pan, -peekOffset);

    mockScrollOffset.value = 120;
    await act(async () => {
      pan.onBegin();
      pan.onUpdate({ translationY: -60 });
    });

    expect(translateYOf(sheet)).toBe(0);
  });

  it('stays where the user pulled it when the peek grows under it', async () => {
    const { sheet, peekOffset, pan, getByTestId } = await renderResting();
    await drag(pan, -peekOffset);

    await fireEvent(getByTestId('place-sheet-peek'), 'layout', {
      nativeEvent: { layout: { x: 0, y: PEEK_Y, width: 375, height: PEEK_HEIGHT + 80 } },
    });
    await settle();

    expect(translateYOf(sheet)).toBe(0);
  });

  it('starts low again when reopened, however it was left', async () => {
    // Re-rendering through the navigation wrapper remounts the screen, so the
    // place is switched from inside it to keep the same sheet mounted.
    let setPlace: (place: BtcMapPlace | null) => void = () => {};
    const { getByTestId, queryByTestId } = await render(
      <ContextForScreen>
        <PlaceSwitchHarness
          exposeSetPlace={(set) => {
            setPlace = set;
          }}
        />
      </ContextForScreen>,
    );
    const sheet = getByTestId('place-sheet');
    const sheetHeight = (StyleSheet.flatten(sheet.props.style).height as number) - BOTTOM_OVERHANG;
    const peekOffset = sheetHeight - (PEEK_Y + PEEK_HEIGHT);
    await fireEvent(getByTestId('place-sheet-peek'), 'layout', {
      nativeEvent: { layout: { x: 0, y: PEEK_Y, width: 375, height: PEEK_HEIGHT } },
    });
    await settle();
    const pan = currentPan();

    await drag(pan, -peekOffset);
    expect(getByTestId('place-sheet-scroll').props.scrollEnabled).toBe(true);

    await act(async () => setPlace(null));
    await settle();
    // The modal hides with it, so there is nothing left to query.
    expect(queryByTestId('place-sheet')).toBeNull();

    await act(async () => setPlace({ ...PLACE }));
    await settle();

    expect(translateYOf(getByTestId('place-sheet'))).toBe(peekOffset);
    expect(getByTestId('place-sheet-scroll').props.scrollEnabled).toBe(false);
  });
});

describe('PlaceSheet when the OS says no', () => {
  it('says so when a link cannot be opened', async () => {
    mockedOpenExternal.mockRejectedValue(new Error('no browser'));
    setDetails(details({ website: 'https://satoshi.example' }));
    const { getByText } = await renderSheet();

    await waitFor(() => expect(getByText('satoshi.example')).toBeTruthy());
    await fireEvent.press(getByText('satoshi.example'));

    await waitFor(() =>
      expect(mockedToastShow).toHaveBeenCalledWith(
        expect.objectContaining({ message: 'Nothing on this phone can open that link' }),
      ),
    );
  });

  it('records a refused share quietly instead of interrupting with a toast', async () => {
    const refusal = new Error('share refused');
    jest.spyOn(Share, 'share').mockRejectedValue(refusal);
    const { getByTestId } = await renderSheet();

    await waitFor(() => expect(getByTestId('share-place')).toBeTruthy());
    await fireEvent.press(getByTestId('share-place'));

    await waitFor(() =>
      expect(mockedRecordAppError).toHaveBeenCalledWith(refusal, {
        expected: true,
        dedupKey: 'btcmap-share',
      }),
    );
    expect(mockedToastShow).not.toHaveBeenCalled();
  });
});

describe('PlaceSheet on Android', () => {
  const originalOS = Platform.OS;

  afterEach(() => {
    Platform.OS = originalOS;
  });

  it('navigates with a geo: link rather than Apple Maps when Google Maps is not installed', async () => {
    Platform.OS = 'android';
    const canOpen = jest.spyOn(Linking, 'canOpenURL').mockResolvedValue(false);
    const { getByText } = await renderSheet();

    await waitFor(() => expect(getByText('Navigate')).toBeTruthy());
    await fireEvent.press(getByText('Navigate'));
    await waitFor(() => expect(Linking.openURL).toHaveBeenCalled());
    canOpen.mockRestore();

    const url = (Linking.openURL as jest.Mock).mock.calls[0][0] as string;
    expect(url).toMatch(/^geo:/);
    expect(url).toContain('51.5072');
  });
});

describe('PlaceSheet details it will not act on', () => {
  it('shows an email address it will not hand to the mail app, untappable', async () => {
    setDetails(details({ email: 'hi@satoshi.example?cc=everyone' }));
    const { getByText } = await renderSheet();

    await waitFor(() => expect(getByText('hi@satoshi.example?cc=everyone')).toBeTruthy());
    await fireEvent.press(getByText('hi@satoshi.example?cc=everyone'));

    expect(Linking.openURL).not.toHaveBeenCalled();
  });

  it('pulses a skeleton for the name and the rows while the details load', async () => {
    setDetails(null, { isLoading: true });
    const { queryByText, getByTestId } = await renderSheet();

    await waitFor(() => expect(getByTestId('share-place')).toBeTruthy());
    expect(queryByText('Unnamed place')).toBeNull();
    expect(queryByText('Satoshi Coffee')).toBeNull();
  });

  it('marks a boosted place, from the snapshot before the details arrive', async () => {
    setDetails(null, { isLoading: true });
    const { getByText } = await renderSheet({
      place: { ...PLACE, boostedUntil: '2999-01-01T00:00:00Z' },
    });

    await waitFor(() => expect(getByText('Boosted')).toBeTruthy());
  });
});
