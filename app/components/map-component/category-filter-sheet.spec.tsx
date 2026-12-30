import { PLACE_CATEGORIES, type PlaceCategory } from '@app/btcmap';
import { PAN_TEST_ID } from '@app/components/bottom-sheet';
import { CategoryFilterSheet } from '@app/components/map-component/category-filter-sheet';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import type React from 'react';
import type { LegacyPanGesture as PanGesture } from 'react-native-gesture-handler';
import { fireGestureHandler, getByGestureTestId } from 'react-native-gesture-handler/jest-utils';

import { ContextForScreen } from '../../../__tests__/screens/helper';

// The rows are `Switch`, whose animated style predates the explicit-dependency
// convention and throws without the Babel plugin. Only that one hook is stubbed
// now: the sheet around them is `BottomSheet`, which reaches gesture-handler
// through the rest of the real module, and replacing the whole of it wholesale
// — as this did while the sheet was hand-rolled here — leaves gesture-handler
// unable to build its animated wrapper.
jest.mock('react-native-reanimated', () => {
  const actual = jest.requireActual('react-native-reanimated');
  return { __esModule: true, ...actual, useAnimatedStyle: () => ({}) };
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
  it('can be thrown away, the same as the sheet a merchant opens', async () => {
    // It could not before it shared their sheet: the filter was a partial copy
    // that had left the gesture behind, so the only way out of it was the
    // scrim.
    const onClose = jest.fn();
    const { getByTestId } = await renderSheet({ onClose });

    await waitFor(() => expect(getByTestId('category-restaurants')).toBeTruthy());

    await act(async () => {
      fireGestureHandler<PanGesture>(getByGestureTestId(PAN_TEST_ID), [
        { translationY: 0, velocityY: 0 },
        { translationY: 200, velocityY: 0 },
        { state: 5, translationY: 200, velocityY: 0 },
      ]);
    });

    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });
});
