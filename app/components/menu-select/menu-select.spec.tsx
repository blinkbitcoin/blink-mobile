import theme from '@app/rne-theme/theme';
import { ThemeProvider } from '@rn-vui/themed';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type React from 'react';

import { MenuSelect } from './menu-select';
import { MenuSelectItem } from './menu-select-item';

const mockBlinkIcon = jest.fn<null, [Record<string, unknown>]>(() => null);

jest.mock('@app/components/atomic/blink-icon', () => ({
  BlinkIcon: (props: Record<string, unknown>) => {
    mockBlinkIcon(props);
    return null;
  },
}));

// Option labels arrive as expressions, as in the settings screens that use MenuSelect
const label = { english: 'English', spanish: 'Spanish', german: 'German' };

const renderWithTheme = async (ui: React.ReactElement) =>
  render(<ThemeProvider theme={theme}>{ui}</ThemeProvider>);

describe('MenuSelect', () => {
  beforeEach(() => {
    mockBlinkIcon.mockClear();
  });

  it('renders each option and marks only the one matching value as selected', async () => {
    await renderWithTheme(
      <MenuSelect value="es" onChange={jest.fn()}>
        <MenuSelectItem value="en" testPropId="lang-en">
          {label.english}
        </MenuSelectItem>
        <MenuSelectItem value="es" testPropId="lang-es">
          {label.spanish}
        </MenuSelectItem>
        <MenuSelectItem value="de">{label.german}</MenuSelectItem>
      </MenuSelect>,
    );

    expect(screen.getByText('English')).toBeTruthy();
    expect(screen.getByText('Spanish')).toBeTruthy();
    expect(screen.getByText('German')).toBeTruthy();
    expect(screen.getByTestId('lang-en')).toBeTruthy();
    expect(screen.getByTestId('lang-es')).toBeTruthy();
    // One check mark, for the selected option only
    expect(mockBlinkIcon).toHaveBeenCalledTimes(1);
    expect(mockBlinkIcon).toHaveBeenCalledWith(expect.objectContaining({ name: 'check-circle' }));
  });

  it('accepts a single child', async () => {
    await renderWithTheme(
      <MenuSelect value="en" onChange={jest.fn()}>
        <MenuSelectItem value="en">{label.english}</MenuSelectItem>
      </MenuSelect>,
    );

    expect(screen.getByText('English')).toBeTruthy();
    expect(mockBlinkIcon).toHaveBeenCalledTimes(1);
  });

  it("calls onChange with the pressed option's value", async () => {
    const onChange = jest.fn(() => Promise.resolve());
    await renderWithTheme(
      <MenuSelect value="en" onChange={onChange}>
        <MenuSelectItem value="en">{label.english}</MenuSelectItem>
        <MenuSelectItem value="es">{label.spanish}</MenuSelectItem>
      </MenuSelect>,
    );

    await act(async () => {
      await fireEvent.press(screen.getByText('Spanish'));
    });

    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith('es');
  });

  it('ignores presses on the selected option', async () => {
    const onChange = jest.fn(() => Promise.resolve());
    await renderWithTheme(
      <MenuSelect value="en" onChange={onChange}>
        <MenuSelectItem value="en">{label.english}</MenuSelectItem>
        <MenuSelectItem value="es">{label.spanish}</MenuSelectItem>
      </MenuSelect>,
    );

    await act(async () => {
      await fireEvent.press(screen.getByText('English'));
    });

    expect(onChange).not.toHaveBeenCalled();
  });

  it('blocks other options while one change is in flight, then unblocks', async () => {
    let finish!: () => void;
    const firstChange = new Promise<void>((resolve) => {
      finish = resolve;
    });
    const onChange = jest
      .fn<Promise<void>, [string]>()
      .mockReturnValueOnce(firstChange)
      .mockResolvedValue(undefined);
    await renderWithTheme(
      <MenuSelect value="en" onChange={onChange}>
        <MenuSelectItem value="en">{label.english}</MenuSelectItem>
        <MenuSelectItem value="es">{label.spanish}</MenuSelectItem>
        <MenuSelectItem value="de">{label.german}</MenuSelectItem>
      </MenuSelect>,
    );

    // The press resolves only once onChange does, which waits on finish(): start it
    // without awaiting, and let its act() settle before pressing again.
    const spanishPress = fireEvent.press(screen.getByText('Spanish'));
    await new Promise<void>((resolve) => {
      setImmediate(resolve);
    });
    await act(async () => {
      await fireEvent.press(screen.getByText('German'));
    });

    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith('es');

    await act(async () => {
      finish();
      await firstChange;
      await spanishPress;
    });
    await act(async () => {
      await fireEvent.press(screen.getByText('German'));
    });

    expect(onChange).toHaveBeenCalledTimes(2);
    expect(onChange).toHaveBeenLastCalledWith('de');
  });
});
