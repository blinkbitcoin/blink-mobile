import { NoteInput } from '@app/components/note-input';
import TypesafeI18n from '@app/i18n/i18n-react';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import theme from '@app/rne-theme/theme';
import { ThemeProvider } from '@rn-vui/themed';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Keyboard, StyleSheet, TextInput } from 'react-native';

loadLocale('en');

describe('NoteInput and the screen reader', () => {
  beforeEach(async () => {
    await render(
      <TypesafeI18n locale="en">
        <ThemeProvider theme={theme}>
          <NoteInput editable value="" onChangeText={jest.fn()} />
        </ThemeProvider>
      </TypesafeI18n>,
    );
  });

  /** Named for what it is, not its test ID, and reached directly, not inside a group. */
  it('reads the input as Add message', () => {
    const input = screen.getByTestId('add-note');

    expect(input.props.accessibilityLabel).toBe('Add message');
    expect(screen.queryByLabelText('add-note')).toBeNull();
  });

  it("leaves the field's wrapper and its pencil out, so the input is the one element", () => {
    const hosts = screen.container.queryAll(() => true);
    // The field's Pressable would otherwise group the input under itself.
    expect(hosts.some((node) => node.props.accessible === false)).toBe(true);
    expect(
      hosts.some((node) => node.props.importantForAccessibility === 'no-hide-descendants'),
    ).toBe(true);
  });
});

describe('NoteInput focus', () => {
  const keyboardListeners: Record<string, () => void> = {};

  beforeEach(async () => {
    jest.spyOn(Keyboard, 'addListener').mockImplementation((event, listener) => {
      keyboardListeners[event] = listener as () => void;
      return { remove: jest.fn() } as unknown as ReturnType<typeof Keyboard.addListener>;
    });
    await render(
      <TypesafeI18n locale="en">
        <ThemeProvider theme={theme}>
          <NoteInput editable value="" onChangeText={jest.fn()} />
        </ThemeProvider>
      </TypesafeI18n>,
    );
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  const fieldColor = () =>
    StyleSheet.flatten(
      screen.container.queryAll((node) => node.props.accessible === false)[0]?.props.style,
    ).backgroundColor;
  const { surfaceInteractive, surfacePressed } = theme.lightColors ?? {};

  it('lifts the field from surfaceInteractive to surfacePressed while it is typed in', async () => {
    const input = screen.getByTestId('add-note');
    expect(fieldColor()).toBe(surfaceInteractive);

    await fireEvent(input, 'focus');
    expect(fieldColor()).toBe(surfacePressed);

    await fireEvent(input, 'blur');
    expect(fieldColor()).toBe(surfaceInteractive);
  });

  /** Android's back gesture closes the keyboard but keeps the field focused. */
  it('lets go of focus when the keyboard closes', async () => {
    const blur = jest.spyOn(TextInput.prototype, 'blur');

    await act(() => keyboardListeners.keyboardDidHide());

    expect(blur).toHaveBeenCalledTimes(1);
  });
});
