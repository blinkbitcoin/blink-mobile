import { useBottomTabBarStyle } from '@app/navigation/bottom-tab-bar-style';
import { light } from '@app/rne-theme/colors';
import theme from '@app/rne-theme/theme';
import { ThemeProvider } from '@rn-vui/themed';
import { renderHook } from '@testing-library/react-native';
import { createElement, type ReactNode } from 'react';
import { StyleSheet, type ViewStyle } from 'react-native';

let mockBottomInset = 0;
jest.mock('react-native-safe-area-context', () => ({
  ...jest.requireActual('react-native-safe-area-context'),
  useSafeAreaInsets: () => ({ top: 0, bottom: mockBottomInset, left: 0, right: 0 }),
}));

const wrapper = ({ children }: { children: ReactNode }) =>
  createElement(ThemeProvider, { theme }, children);

const renderStyle = async () => renderHook(() => useBottomTabBarStyle(), { wrapper });

describe('useBottomTabBarStyle', () => {
  beforeEach(() => {
    mockBottomInset = 0;
  });

  it('is a 60 tall bar on the background colour without a home indicator', async () => {
    const { result } = await renderStyle();

    expect(StyleSheet.flatten(result.current) as ViewStyle).toEqual({
      paddingTop: 4,
      backgroundColor: light.backgroundDefault,
      borderTopColor: light.neutral,
      height: 60,
      paddingBottom: 0,
    });
  });

  it('clears the home indicator on top of its own height', async () => {
    mockBottomInset = 34;

    const { result } = await renderStyle();

    expect(StyleSheet.flatten(result.current)).toMatchObject({ height: 94, paddingBottom: 34 });
  });

  /** The map screen restores the bar from an effect keyed on this style. */
  it('hands back the same style across renders', async () => {
    const { result, rerender } = await renderStyle();
    const first = result.current;

    await rerender({});

    expect(result.current).toBe(first);
  });
});
