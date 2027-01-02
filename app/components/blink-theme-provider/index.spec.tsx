import { BlinkThemeProvider } from '@app/components/blink-theme-provider';
import theme from '@app/rne-theme/theme';
import { useTheme } from '@rn-vui/themed';
import { render, screen } from '@testing-library/react-native';
import type React from 'react';
import { Appearance, Text } from 'react-native';

const mockThemePreference = jest.fn<string, []>();
jest.mock('@app/hooks/use-effective-theme', () => ({
  useEffectiveTheme: () => ({ theme: mockThemePreference(), setTheme: jest.fn() }),
}));

/** A host element carrying the props the provider hands it, so the tree shows each entry. */
jest.mock('react-native/Libraries/Components/StatusBar/StatusBar', () => {
  const ReactActual = jest.requireActual<typeof React>('react');
  return {
    __esModule: true,
    default: (props: object) => ReactActual.createElement('StatusBar', props),
  };
});

const ModeProbe: React.FC = () => {
  const {
    theme: { mode, colors },
  } = useTheme();
  return (
    <>
      <Text testID="mode">{mode}</Text>
      <Text testID="primary">{colors.accent}</Text>
    </>
  );
};

const renderedMode = async () => {
  const { getByTestId } = await render(
    <BlinkThemeProvider>
      <ModeProbe />
    </BlinkThemeProvider>,
  );
  return getByTestId('mode').props.children;
};

describe('BlinkThemeProvider', () => {
  let colorScheme: jest.SpyInstance;

  beforeEach(() => {
    colorScheme = jest.spyOn(Appearance, 'getColorScheme');
  });

  afterEach(() => {
    colorScheme.mockRestore();
  });

  it('renders its children', async () => {
    mockThemePreference.mockReturnValue('light');
    const { getByText } = await render(
      <BlinkThemeProvider>
        <Text>child</Text>
      </BlinkThemeProvider>,
    );

    expect(getByText('child')).toBeTruthy();
  });

  it('uses the explicit light preference without asking the system', async () => {
    mockThemePreference.mockReturnValue('light');

    expect(await renderedMode()).toBe('light');
    expect(colorScheme).not.toHaveBeenCalled();
  });

  it('uses the explicit dark preference without asking the system', async () => {
    mockThemePreference.mockReturnValue('dark');
    colorScheme.mockReturnValue('light');

    expect(await renderedMode()).toBe('dark');
    expect(colorScheme).not.toHaveBeenCalled();
  });

  it('follows a dark system scheme when the preference is system', async () => {
    mockThemePreference.mockReturnValue('system');
    colorScheme.mockReturnValue('dark');

    expect(await renderedMode()).toBe('dark');
  });

  it('follows a light system scheme when the preference is system', async () => {
    mockThemePreference.mockReturnValue('system');
    colorScheme.mockReturnValue('light');

    expect(await renderedMode()).toBe('light');
  });

  it('falls back to light when the system reports no scheme', async () => {
    mockThemePreference.mockReturnValue('system');
    colorScheme.mockReturnValue(null);

    expect(await renderedMode()).toBe('light');
  });

  it('falls back to light when the system reports an unknown scheme', async () => {
    mockThemePreference.mockReturnValue('system');
    colorScheme.mockReturnValue('unspecified' as never);

    expect(await renderedMode()).toBe('light');
  });

  it('applies the app palette for the chosen mode', async () => {
    mockThemePreference.mockReturnValue('dark');
    const { getByTestId } = await render(
      <BlinkThemeProvider>
        <ModeProbe />
      </BlinkThemeProvider>,
    );

    expect(getByTestId('primary').props.children).toBe(theme.darkColors?.accent);
  });
});

describe('BlinkThemeProvider base status bar', () => {
  const baseBarStyle = async () => {
    await render(<BlinkThemeProvider>{null}</BlinkThemeProvider>);
    return screen.container
      .queryAll((node) => node.type === 'StatusBar')
      .map((bar) => bar.props.barStyle);
  };

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('uses dark icons in the light theme', async () => {
    mockThemePreference.mockReturnValue('light');
    expect(await baseBarStyle()).toEqual(['dark-content']);
  });

  it('uses light icons in the dark theme', async () => {
    mockThemePreference.mockReturnValue('dark');
    expect(await baseBarStyle()).toEqual(['light-content']);
  });

  it('follows the system scheme when the theme is set by the system', async () => {
    mockThemePreference.mockReturnValue('system');
    jest.spyOn(Appearance, 'getColorScheme').mockReturnValue('dark');
    expect(await baseBarStyle()).toEqual(['light-content']);
  });
});
