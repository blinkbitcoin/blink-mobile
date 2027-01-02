import { Screen } from '@app/components/screen';
import { NavigationContext } from '@react-navigation/native';
import { act, render, screen } from '@testing-library/react-native';
import type React from 'react';
import { Text } from 'react-native';
import type { TestInstance } from 'test-renderer';

/** The scroll view, keyboard avoider and status bar are stood in by host elements carrying
 *  the props Screen hands them, so the tree shows what each one was given. This also keeps
 *  the gesture-handler ScrollView, which sets state on a timer after mount, out of the test. */
jest.mock('react-native-gesture-handler', () => {
  const ReactActual = jest.requireActual<typeof React>('react');
  return {
    ScrollView: (props: React.PropsWithChildren<object>) =>
      ReactActual.createElement('ScrollView', props),
  };
});

jest.mock('react-native/Libraries/Components/Keyboard/KeyboardAvoidingView', () => {
  const ReactActual = jest.requireActual<typeof React>('react');
  return {
    __esModule: true,
    default: (props: React.PropsWithChildren<object>) =>
      ReactActual.createElement('KeyboardAvoidingView', props),
  };
});

jest.mock('react-native/Libraries/Components/StatusBar/StatusBar', () => {
  const ReactActual = jest.requireActual<typeof React>('react');
  return {
    __esModule: true,
    default: (props: object) => ReactActual.createElement('StatusBar', props),
  };
});

const allOfType = (type: string): TestInstance[] =>
  screen.container.queryAll((node) => node.type === type);

const oneOfType = (type: string): TestInstance => {
  const found = allOfType(type);
  expect(found).toHaveLength(1);
  return found[0];
};

let mockThemeMode = 'light';
jest.mock('@rn-vui/themed', () => ({
  useTheme: () => ({ theme: { mode: mockThemeMode, colors: { backgroundDefault: '#FFFFFF' } } }),
}));

let mockIsIos = false;
jest.mock('@app/utils/helper', () => ({
  get isIos() {
    return mockIsIos;
  },
}));

jest.mock('react-native-safe-area-context', () => {
  const ReactActual = jest.requireActual<typeof React>('react');
  return {
    SafeAreaView: ({ children, ...props }: React.PropsWithChildren<object>) =>
      ReactActual.createElement('SafeAreaView', { ...props, testID: 'safe-area' }, children),
  };
});

const renderScreen = async (props: React.ComponentProps<typeof Screen> = {}) =>
  render(
    <Screen {...props}>
      <Text>content</Text>
    </Screen>,
  );

describe('Screen safe-area edges', () => {
  it('defaults to all edges when the header is hidden', async () => {
    const { getByTestId } = await renderScreen({ headerShown: false });
    expect(getByTestId('safe-area').props.edges).toEqual(['top', 'left', 'right', 'bottom']);
  });

  it('defaults to side and bottom edges when a header is shown', async () => {
    const { getByTestId } = await renderScreen();
    expect(getByTestId('safe-area').props.edges).toEqual(['left', 'right', 'bottom']);
  });

  it('lets the edges prop override the derived edges', async () => {
    const { getByTestId } = await renderScreen({
      headerShown: false,
      edges: ['top', 'left', 'right'],
    });
    expect(getByTestId('safe-area').props.edges).toEqual(['top', 'left', 'right']);
  });

  it('applies the edges override on scrolling screens too', async () => {
    const { getByTestId } = await renderScreen({ preset: 'scroll', edges: ['left', 'right'] });
    expect(getByTestId('safe-area').props.edges).toEqual(['left', 'right']);
  });

  it('renders no SafeAreaView when unsafe, even with edges set', async () => {
    const { queryByTestId } = await renderScreen({ unsafe: true, edges: ['bottom'] });
    expect(queryByTestId('safe-area')).toBeNull();
  });
});

const presets = [undefined, 'scroll'] as const;

describe.each(presets)('Screen with preset %s', (preset) => {
  beforeEach(() => {
    mockThemeMode = 'light';
    mockIsIos = false;
  });

  it('renders its children', async () => {
    const { getByText } = await renderScreen({ preset });
    expect(getByText('content')).toBeTruthy();
  });

  it('uses dark status bar content in light mode', async () => {
    await renderScreen({ preset });
    expect(oneOfType('StatusBar').props.barStyle).toBe('dark-content');
  });

  it('uses light status bar content in dark mode', async () => {
    mockThemeMode = 'dark';
    await renderScreen({ preset });
    expect(oneOfType('StatusBar').props.barStyle).toBe('light-content');
  });

  it('lets the statusBar prop override the theme-derived bar style', async () => {
    mockThemeMode = 'dark';
    await renderScreen({ preset, statusBar: 'dark-content' });
    expect(oneOfType('StatusBar').props.barStyle).toBe('dark-content');
  });

  it('defaults to the theme white background', async () => {
    await renderScreen({ preset });
    expect(oneOfType('KeyboardAvoidingView').props.style).toContainEqual({
      backgroundColor: '#FFFFFF',
    });
  });

  it('uses the backgroundColor prop when given', async () => {
    await renderScreen({ preset, backgroundColor: '#123456' });
    expect(oneOfType('KeyboardAvoidingView').props.style).toContainEqual({
      backgroundColor: '#123456',
    });
  });

  it('has no keyboard offset and no avoiding behaviour on Android by default', async () => {
    await renderScreen({ preset });
    const avoider = oneOfType('KeyboardAvoidingView');
    expect(avoider.props.keyboardVerticalOffset).toBe(0);
    expect(avoider.props.behavior).toBeUndefined();
  });

  it('pads for the keyboard on iOS and applies the header offset', async () => {
    mockIsIos = true;
    await renderScreen({
      preset,
      keyboardOffset: 'navigationHeader',
    });
    const avoider = oneOfType('KeyboardAvoidingView');
    expect(avoider.props.behavior).toBe('padding');
    expect(avoider.props.keyboardVerticalOffset).toBe(100);
  });
});

describe('Screen layout', () => {
  beforeEach(() => {
    mockThemeMode = 'light';
    mockIsIos = false;
  });

  it('applies the style prop to the safe area of a fixed screen', async () => {
    const { getByTestId } = await renderScreen({ style: { padding: 7 } });
    expect(getByTestId('safe-area').props.style).toContainEqual({ padding: 7 });
  });

  it('applies an empty style to a fixed screen without a style prop', async () => {
    const { getByTestId } = await renderScreen();
    expect(getByTestId('safe-area').props.style).toContainEqual({});
  });

  it('renders no scroll view for a fixed screen', async () => {
    await renderScreen({ preset: 'fixed' });
    expect(allOfType('ScrollView')).toHaveLength(0);
  });

  it('puts the content of a scrolling screen in a scroll view with the style on its content', async () => {
    await renderScreen({
      preset: 'scroll',
      style: { padding: 7 },
      keyboardShouldPersistTaps: 'handled',
    });
    const scroll = oneOfType('ScrollView');
    expect(scroll.props.contentContainerStyle).toContainEqual({ padding: 7 });
    expect(scroll.props.keyboardShouldPersistTaps).toBe('handled');
  });

  it('gives the scroll view content an empty style without a style prop', async () => {
    await renderScreen({ preset: 'scroll' });
    expect(oneOfType('ScrollView').props.contentContainerStyle).toContainEqual({});
  });

  it('renders no SafeAreaView on an unsafe scrolling screen', async () => {
    const { queryByTestId, getByText } = await renderScreen({ preset: 'scroll', unsafe: true });
    expect(queryByTestId('safe-area')).toBeNull();
    expect(getByText('content')).toBeTruthy();
  });

  it('uses all edges on a scrolling screen with the header hidden', async () => {
    const { getByTestId } = await renderScreen({ preset: 'scroll', headerShown: false });
    expect(getByTestId('safe-area').props.edges).toEqual(['top', 'left', 'right', 'bottom']);
  });

  it('uses side and bottom edges on a scrolling screen with a header', async () => {
    const { getByTestId } = await renderScreen({ preset: 'scroll' });
    expect(getByTestId('safe-area').props.edges).toEqual(['left', 'right', 'bottom']);
  });
});

describe('Screen keyboard avoidance', () => {
  const keyboardAvoidingProps = async (props: React.ComponentProps<typeof Screen> = {}) => {
    await renderScreen(props);
    return oneOfType('KeyboardAvoidingView').props;
  };

  beforeEach(() => {
    mockIsIos = true;
  });

  it('lifts the content on iOS', async () => {
    expect((await keyboardAvoidingProps()).behavior).toBe('padding');
  });

  it('leaves Android alone unless the screen asks', async () => {
    mockIsIos = false;
    expect((await keyboardAvoidingProps()).behavior).toBeUndefined();
  });

  /** Edge-to-edge no longer resizes Android's window for the keyboard. */
  it('lifts the content on Android when the screen asks', async () => {
    mockIsIos = false;
    expect((await keyboardAvoidingProps({ avoidKeyboardOnAndroid: true })).behavior).toBe(
      'padding',
    );
  });

  it('takes an exact offset over the preset one', async () => {
    expect(
      (await keyboardAvoidingProps({ keyboardOffset: 'navigationHeader' })).keyboardVerticalOffset,
    ).toBe(100);
    expect(
      (
        await keyboardAvoidingProps({
          keyboardOffset: 'navigationHeader',
          keyboardVerticalOffset: 64,
        })
      ).keyboardVerticalOffset,
    ).toBe(64);
  });

  it('can turn the lift off, on scrolling screens too', async () => {
    expect((await keyboardAvoidingProps()).enabled).toBe(true);
    expect((await keyboardAvoidingProps({ avoidKeyboardEnabled: false })).enabled).toBe(false);
    expect(
      (await keyboardAvoidingProps({ preset: 'scroll', avoidKeyboardEnabled: false })).enabled,
    ).toBe(false);
  });
});

type FocusEvent = 'focus' | 'blur';

const createNavigation = (initiallyFocused: boolean) => {
  let focused = initiallyFocused;
  const listeners: Record<FocusEvent, Set<() => void>> = {
    focus: new Set(),
    blur: new Set(),
  };
  const navigation = {
    isFocused: () => focused,
    addListener: (event: FocusEvent, listener: () => void) => {
      listeners[event].add(listener);
      return () => listeners[event].delete(listener);
    },
  };
  const emit = (event: FocusEvent) => {
    focused = event === 'focus';
    return act(() => {
      for (const listener of listeners[event]) listener();
    });
  };
  return {
    navigation: navigation as unknown as React.ContextType<typeof NavigationContext>,
    focus: () => emit('focus'),
    blur: () => emit('blur'),
    listenerCount: () => listeners.focus.size + listeners.blur.size,
  };
};

describe('Screen status bar', () => {
  const statusBars = () => allOfType('StatusBar').map((bar) => bar.props.barStyle);

  it("renders the theme's bar style outside a navigator", async () => {
    await renderScreen();
    expect(statusBars()).toEqual(['dark-content']);
  });

  it.each(['fixed', 'scroll'] as const)(
    'renders its bar only while focused (%s preset)',
    async (preset) => {
      const { navigation, focus, blur } = createNavigation(true);
      await render(
        <NavigationContext.Provider value={navigation}>
          <Screen preset={preset} statusBar="light-content" />
        </NavigationContext.Provider>,
      );
      expect(statusBars()).toEqual(['light-content']);

      await blur();
      expect(statusBars()).toEqual([]);

      await focus();
      expect(statusBars()).toEqual(['light-content']);
    },
  );

  it('renders no bar for a screen mounted in the background', async () => {
    const { navigation } = createNavigation(false);
    await render(
      <NavigationContext.Provider value={navigation}>
        <Screen />
      </NavigationContext.Provider>,
    );
    expect(statusBars()).toEqual([]);
  });

  it('picks up a focus that lands before it starts listening', async () => {
    const { navigation } = createNavigation(false);
    let focused = false;
    // Blurred on first render, focused by the time the listeners attach, with no event to hear.
    const focusedLate = {
      ...navigation,
      isFocused: () => focused,
      addListener: (...args: Parameters<NonNullable<typeof navigation>['addListener']>) => {
        focused = true;
        return navigation?.addListener(...args);
      },
    } as typeof navigation;
    await render(
      <NavigationContext.Provider value={focusedLate}>
        <Screen />
      </NavigationContext.Provider>,
    );
    expect(statusBars()).toEqual(['dark-content']);
  });

  it('stops listening for focus changes once unmounted', async () => {
    const { navigation, listenerCount } = createNavigation(true);
    const view = await render(
      <NavigationContext.Provider value={navigation}>
        <Screen />
      </NavigationContext.Provider>,
    );
    expect(listenerCount()).toBe(2);

    await view.unmount();
    expect(listenerCount()).toBe(0);
  });

  /** Tabs stay mounted, and React Native applies the last mounted StatusBar entry. */
  it('gives Home its own bar style back after leaving the Earn tab', async () => {
    const home = createNavigation(true);
    const earn = createNavigation(false);
    await render(
      <>
        <NavigationContext.Provider value={home.navigation}>
          <Screen />
        </NavigationContext.Provider>
        <NavigationContext.Provider value={earn.navigation}>
          <Screen statusBar="light-content" />
        </NavigationContext.Provider>
      </>,
    );

    await home.blur();
    await earn.focus();
    expect(statusBars()).toEqual(['light-content']);

    await earn.blur();
    await home.focus();
    expect(statusBars()).toEqual(['dark-content']);
  });
});
