import { PLACE_CATEGORIES, type PlaceCategory } from '@app/btcmap';
import { CategoryFilterSheet } from '@app/components/map-component/category-filter-sheet';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import type React from 'react';
import { Dimensions, StyleSheet } from 'react-native';

import { ContextForScreen } from '../../../__tests__/screens/helper';

// The rows are `Switch`, whose animated style predates the explicit-dependency
// convention and throws without the Babel plugin. Same stand-in as switch.spec.
//
// The shared value is held in a ref and the animated style is run on every
// render, so the sheet's slide can be read off its style.
const mockWithTiming = jest.fn((value: number, _config?: unknown) => value);
jest.mock('react-native-reanimated', () => {
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    __esModule: true,
    default: { View },
    useSharedValue: (initial: number) =>
      jest.requireActual<typeof import('react')>('react').useRef({ value: initial }).current,
    useAnimatedStyle: (worklet: () => object) => worklet(),
    withTiming: (value: number, config?: unknown) => mockWithTiming(value, config),
    interpolateColor: () => 'transparent',
  };
});

jest.mock('react-native-safe-area-context', () => ({
  ...jest.requireActual('react-native-safe-area-context'),
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

const renderSheet = async (props: Partial<React.ComponentProps<typeof CategoryFilterSheet>> = {}) =>
  render(
    <ContextForScreen>
      <CategoryFilterSheet
        isVisible
        selected={new Set<PlaceCategory>()}
        onChange={jest.fn()}
        onClose={jest.fn()}
        {...props}
      />
    </ContextForScreen>,
  );

beforeEach(() => {
  jest.clearAllMocks();
  loadLocale('en');
});

describe('CategoryFilterSheet', () => {
  it('offers every category, so nothing on the map is unfilterable', async () => {
    const { getByTestId } = await renderSheet();

    await waitFor(() => expect(getByTestId('category-restaurants')).toBeTruthy());
    PLACE_CATEGORIES.forEach((category) => {
      expect(getByTestId(`category-${category}`)).toBeTruthy();
    });
  });

  it('switches a category on', async () => {
    const onChange = jest.fn();
    const { getByTestId } = await renderSheet({ onChange });

    await waitFor(() => expect(getByTestId('category-groceries')).toBeTruthy());
    await fireEvent(getByTestId('category-groceries'), 'pressIn');

    expect(onChange).toHaveBeenCalledWith(new Set(['groceries']));
  });

  it('switches one back off without disturbing the rest', async () => {
    const onChange = jest.fn();
    const { getByTestId } = await renderSheet({
      selected: new Set<PlaceCategory>(['groceries', 'bars']),
      onChange,
    });

    await waitFor(() => expect(getByTestId('category-bars')).toBeTruthy());
    await fireEvent(getByTestId('category-bars'), 'pressIn');

    expect(onChange).toHaveBeenCalledWith(new Set(['groceries']));
  });

  it('selects the lot in one press', async () => {
    const onChange = jest.fn();
    const { getByText } = await renderSheet({ onChange });

    await waitFor(() => expect(getByText('Select all')).toBeTruthy());
    await fireEvent.press(getByText('Select all'));

    expect(onChange).toHaveBeenCalledWith(new Set(PLACE_CATEGORIES));
  });

  it('turns into a way back to the whole map once everything is on', async () => {
    const onChange = jest.fn();
    const { getByText } = await renderSheet({
      selected: new Set(PLACE_CATEGORIES),
      onChange,
    });

    await waitFor(() => expect(getByText('Clear all')).toBeTruthy());
    await fireEvent.press(getByText('Clear all'));

    // Empty is "show everything", so this is the same map — arrived at without
    // fifteen presses.
    expect(onChange).toHaveBeenCalledWith(new Set());
  });

  it('closes when the scrim behind it is pressed', async () => {
    const onClose = jest.fn();
    const { getByLabelText } = await renderSheet({ onClose });

    await waitFor(() => expect(getByLabelText('Close')).toBeTruthy());
    await fireEvent.press(getByLabelText('Close'));

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('closes on the system back gesture', async () => {
    const onClose = jest.fn();
    const view = await renderSheet({ onClose });

    // Modal is a host element in the React Native Jest preset's Modal mock.
    const modalHosts = () => view.container.queryAll((node) => node.type === 'Modal');
    await waitFor(() => expect(modalHosts()).toHaveLength(1));
    modalHosts()[0].props.onRequestClose();

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('is sized to six tenths of the window and slides up from below it', async () => {
    const sheetHeight = Math.round(Dimensions.get('window').height * 0.6);
    const { getByTestId } = await renderSheet();

    await waitFor(() => expect(getByTestId('category-filter-sheet')).toBeTruthy());
    const style = StyleSheet.flatten(getByTestId('category-filter-sheet').props.style);

    expect(style.height).toBe(sheetHeight);
    // The first frame is drawn before the slide starts: still a sheet's height down.
    expect(style.transform).toEqual([{ translateY: sheetHeight }]);
    expect(mockWithTiming).toHaveBeenCalledWith(0, { duration: 220 });
  });

  it('slides back down when it is hidden', async () => {
    const sheetHeight = Math.round(Dimensions.get('window').height * 0.6);
    const { queryByTestId, rerender } = await renderSheet();
    await waitFor(() => expect(mockWithTiming).toHaveBeenCalledWith(0, { duration: 220 }));
    mockWithTiming.mockClear();

    await rerender(
      <ContextForScreen>
        <CategoryFilterSheet
          isVisible={false}
          selected={new Set<PlaceCategory>()}
          onChange={jest.fn()}
          onClose={jest.fn()}
        />
      </ContextForScreen>,
    );

    await waitFor(() =>
      expect(mockWithTiming).toHaveBeenCalledWith(sheetHeight, { duration: 220 }),
    );
    // The modal it sits in is hidden too, so nothing of it is left on screen.
    expect(queryByTestId('category-filter-sheet')).toBeNull();
  });
});
