import { MapSearchBar, searchBarBottom } from '@app/components/map-component/map-search-bar';
import TypesafeI18n from '@app/i18n/i18n-react';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import { light } from '@app/rne-theme/colors';
import theme from '@app/rne-theme/theme';
import { ThemeProvider } from '@rn-vui/themed';
import { fireEvent, render } from '@testing-library/react-native';
import type React from 'react';
import { StyleSheet } from 'react-native';

const mockIcon = jest.fn();
jest.mock('@app/components/atomic/blink-icon', () => ({
  BlinkIcon: (props: Record<string, unknown>) => {
    mockIcon(props);
    return null;
  },
}));

const renderBar = async (props: Partial<React.ComponentProps<typeof MapSearchBar>> = {}) => {
  const onSearchPress = jest.fn();
  const onFilterPress = jest.fn();
  const screen = await render(
    <ThemeProvider theme={theme}>
      <TypesafeI18n locale="en">
        <MapSearchBar
          topInset={20}
          onSearchPress={onSearchPress}
          onFilterPress={onFilterPress}
          isFiltered={false}
          {...props}
        />
      </TypesafeI18n>
    </ThemeProvider>,
  );
  return { ...screen, onSearchPress, onFilterPress };
};

const iconNamed = (name: string): Record<string, unknown> | undefined =>
  mockIcon.mock.calls
    .map(([props]: [Record<string, unknown>]) => props)
    .reverse()
    .find((props) => props.name === name);

beforeEach(() => {
  jest.clearAllMocks();
  loadLocale('en');
});

describe('searchBarBottom', () => {
  it('is the inset plus the gap above the bar plus the bar itself', () => {
    expect(searchBarBottom(0)).toBe(56);
    expect(searchBarBottom(47)).toBe(103);
  });
});

describe('MapSearchBar', () => {
  it('opens the search from a field labelled as one', async () => {
    const { getByTestId, getByText, onSearchPress, onFilterPress } = await renderBar();

    const field = getByTestId('open-place-search');
    expect(field.props.accessibilityRole).toBe('search');
    expect(field.props.accessibilityLabel).toBe('Search');
    expect(getByText('Search')).toBeTruthy();

    await fireEvent.press(field);

    expect(onSearchPress).toHaveBeenCalledTimes(1);
    expect(onFilterPress).not.toHaveBeenCalled();
  });

  it('opens the filter from its own button', async () => {
    const { getByTestId, onSearchPress, onFilterPress } = await renderBar();

    const filter = getByTestId('open-category-filter');
    expect(filter.props.accessibilityLabel).toBe('Filters');

    await fireEvent.press(filter);

    expect(onFilterPress).toHaveBeenCalledTimes(1);
    expect(onSearchPress).not.toHaveBeenCalled();
  });

  it('sits below the inset it is handed', async () => {
    const { getByTestId } = await renderBar({ topInset: 30 });

    // The bar is the container that lets presses through to the map around it.
    let bar = getByTestId('open-place-search').parent;
    while (bar && bar.props.pointerEvents !== 'box-none') bar = bar.parent;

    expect(StyleSheet.flatten(bar?.props.style)).toMatchObject({
      position: 'absolute',
      top: 42,
    });
  });

  it('draws the filter on the background, and the dots in the accent, while nothing is filtered', async () => {
    const { getByTestId } = await renderBar({ isFiltered: false });

    const filter = getByTestId('open-category-filter');
    expect(filter.props.accessibilityState).toMatchObject({ selected: false });
    expect(StyleSheet.flatten(filter.props.style).backgroundColor).toBe(light.white);
    expect(iconNamed('ellipsis')).toMatchObject({
      color: light.primary,
      weight: 'bold',
      size: 22,
    });
    expect(iconNamed('magnifying-glass')).toMatchObject({
      color: light.primary,
      size: 20,
    });
  });

  it('fills the filter with the accent, and turns the dots white, once something is filtered', async () => {
    const { getByTestId } = await renderBar({ isFiltered: true });

    const filter = getByTestId('open-category-filter');
    expect(filter.props.accessibilityState).toMatchObject({ selected: true });
    expect(StyleSheet.flatten(filter.props.style).backgroundColor).toBe(light.primary);
    expect(iconNamed('ellipsis')).toMatchObject({ color: light.white });
  });
});
