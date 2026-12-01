import { GaloyThemeProvider } from '@app/components/galoy-theme-provider';
import theme from '@app/rne-theme/theme';
import { useTheme } from '@rn-vui/themed';
import { render } from '@testing-library/react-native';
import type React from 'react';
import { Appearance, Text } from 'react-native';

const mockThemePreference = jest.fn<string, []>();
jest.mock('@app/hooks/use-effective-theme', () => ({
  useEffectiveTheme: () => ({ theme: mockThemePreference(), setTheme: jest.fn() }),
}));

const ModeProbe: React.FC = () => {
  const {
    theme: { mode, colors },
  } = useTheme();
  return (
    <>
      <Text testID="mode">{mode}</Text>
      <Text testID="primary">{colors.primary}</Text>
    </>
  );
};

const renderedMode = async () => {
  const { getByTestId } = await render(
    <GaloyThemeProvider>
      <ModeProbe />
    </GaloyThemeProvider>,
  );
  return getByTestId('mode').props.children;
};

describe('GaloyThemeProvider', () => {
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
      <GaloyThemeProvider>
        <Text>child</Text>
      </GaloyThemeProvider>,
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
      <GaloyThemeProvider>
        <ModeProbe />
      </GaloyThemeProvider>,
    );

    expect(getByTestId('primary').props.children).toBe(theme.darkColors?.primary);
  });
});
