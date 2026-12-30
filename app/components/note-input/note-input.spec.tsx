import TypesafeI18n from '@app/i18n/i18n-react';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import { light } from '@app/rne-theme/colors';
import theme from '@app/rne-theme/theme';
import { ThemeProvider } from '@rn-vui/themed';
import { fireEvent, render, screen } from '@testing-library/react-native';
import type React from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

jest.mock('@app/components/atomic/blink-icon', () => ({
  BlinkIcon: (props: { name: string; size: number; color?: string }) => (
    <View testID={`blink-icon-${props.name}`} {...props} />
  ),
}));

import { NoteInput } from '@app/components/note-input/note-input';

loadLocale('en');

let mockIsIos = false;
jest.mock('@app/utils/helper', () => ({
  ...jest.requireActual('@app/utils/helper'),
  get isIos() {
    return mockIsIos;
  },
}));

const renderNote = async (ui: React.ReactElement) =>
  await render(
    <ThemeProvider theme={theme}>
      <TypesafeI18n locale="en">{ui}</TypesafeI18n>
    </ThemeProvider>,
  );

// The pencil is hidden from the screen reader (the field is the one target), so the
// queries for it reach hidden elements.
const outerStyle = (root: ReturnType<Awaited<ReturnType<typeof render>>['toJSON']>) => {
  if (!root || Array.isArray(root)) throw new Error('expected a single root node');
  return StyleSheet.flatten(root.props.style);
};

const customStyle = { marginTop: 7 };

describe('NoteInput', () => {
  it('renders an empty input with the add-note placeholder and the default sizes', async () => {
    const { getByTestId } = await renderNote(<NoteInput />);

    const input = getByTestId('add-note');
    expect(input.props.placeholder).toBe('Add message');
    expect(input.props.placeholderTextColor).toBe(light.textOnBackground);
    expect(input.props.maxLength).toBe(500);
    expect(input.props.selectTextOnFocus).toBe(true);
    // Named for what it is, not by the test ID.
    expect(input.props.accessibilityLabel).toBe('Add message');
    expect(StyleSheet.flatten(input.props.style).fontSize).toBe(16);

    const icon = getByTestId('blink-icon-pencil', { includeHiddenElements: true });
    expect(icon.props.size).toBe(18);
    expect(icon.props.color).toBe(light.accent);
  });

  it('is dimmed and tall by default because editable is not set', async () => {
    const { toJSON, getByTestId } = await renderNote(<NoteInput />);

    const style = outerStyle(toJSON());
    expect(style.opacity).toBe(0.5);
    expect(style.minHeight).toBe(60);
    expect(getByTestId('add-note').props.editable).toBeUndefined();
  });

  it('is fully opaque when editable and shorter when not big', async () => {
    const { toJSON, getByTestId } = await renderNote(<NoteInput editable big={false} />);

    const style = outerStyle(toJSON());
    expect(style.opacity).toBe(1);
    expect(style.minHeight).toBe(50);
    expect(getByTestId('add-note').props.editable).toBe(true);
  });

  it('applies the custom style, font size and icon size', async () => {
    const { toJSON, getByTestId } = await renderNote(
      <NoteInput style={customStyle} fontSize={20} iconSize={30} />,
    );

    expect(outerStyle(toJSON()).marginTop).toBe(7);
    expect(StyleSheet.flatten(getByTestId('add-note').props.style).fontSize).toBe(20);
    expect(getByTestId('blink-icon-pencil', { includeHiddenElements: true }).props.size).toBe(30);
  });

  it('shows the value and forwards text changes and blur', async () => {
    const onChangeText = jest.fn();
    const onBlur = jest.fn();
    const { getByTestId, getByDisplayValue } = await renderNote(
      <NoteInput editable value="Lunch" onChangeText={onChangeText} onBlur={onBlur} />,
    );

    expect(getByDisplayValue('Lunch')).toBeTruthy();

    await fireEvent.changeText(getByTestId('add-note'), 'Dinner');
    expect(onChangeText).toHaveBeenCalledWith('Dinner');

    await fireEvent(getByTestId('add-note'), 'blur');
    expect(onBlur).toHaveBeenCalledTimes(1);
  });

  it('focuses the input when the note icon is pressed', async () => {
    const focus = jest.spyOn(TextInput.prototype, 'focus');
    const { getByTestId } = await renderNote(<NoteInput editable />);

    await fireEvent.press(getByTestId('blink-icon-pencil', { includeHiddenElements: true }));

    expect(focus).toHaveBeenCalledTimes(1);
    focus.mockRestore();
  });
});

describe('NoteInput with its own placeholder', () => {
  /** A field that is not a note (the transaction's note to self) must not read as one. */
  it('shows and reads the placeholder instead of Add message', async () => {
    await render(
      <TypesafeI18n locale="en">
        <ThemeProvider theme={theme}>
          <NoteInput editable value="" placeholder="Add note to self" maxLength={140} />
        </ThemeProvider>
      </TypesafeI18n>,
    );
    const input = screen.getByTestId('add-note');

    expect(input.props.placeholder).toBe('Add note to self');
    expect(input.props.accessibilityLabel).toBe('Add note to self');
    expect(input.props.maxLength).toBe(140);
  });

  it('keeps Add message and the 500 cap when the caller sets neither', async () => {
    await render(
      <TypesafeI18n locale="en">
        <ThemeProvider theme={theme}>
          <NoteInput editable value="" />
        </ThemeProvider>
      </TypesafeI18n>,
    );
    const input = screen.getByTestId('add-note');

    expect(input.props.placeholder).toBe('Add message');
    expect(input.props.maxLength).toBe(500);
  });
});

/** iOS lays a single-line input out from its baseline, so a fixed line height pushes the
 *  text below the field's centre; there the font's own metrics set the line. */
describe('NoteInput text line', () => {
  const renderEditableNote = async () =>
    await renderNote(<NoteInput editable value="" onChangeText={jest.fn()} />);
  const inputStyle = () => StyleSheet.flatten(screen.getByTestId('add-note').props.style);

  afterEach(async () => {
    mockIsIos = false;
  });

  it('keeps a 20 line on Android', async () => {
    await renderEditableNote();

    expect(inputStyle()).toEqual(expect.objectContaining({ lineHeight: 20, paddingVertical: 0 }));
  });

  it('sets no line height on iOS', async () => {
    mockIsIos = true;
    await renderEditableNote();

    expect(inputStyle().lineHeight).toBeUndefined();
    expect(inputStyle().paddingVertical).toBe(0);
  });
});

describe('NoteInput clear button', () => {
  const renderNote = async (props: { value: string; clearable?: boolean }) => {
    const onChangeText = jest.fn();
    await render(
      <TypesafeI18n locale="en">
        <ThemeProvider theme={theme}>
          <NoteInput editable onChangeText={onChangeText} {...props} />
        </ThemeProvider>
      </TypesafeI18n>,
    );
    return onChangeText;
  };

  it('empties the field from the close icon while it holds text', async () => {
    const onChangeText = await renderNote({ value: 'Exchange withdrawal', clearable: true });

    const clear = screen.getByTestId('clear-note');
    expect(clear.props.accessibilityLabel).toBe('Clear note');
    await fireEvent.press(clear);

    expect(onChangeText).toHaveBeenCalledWith('');
  });

  it('keeps the pencil while the field is empty', async () => {
    await renderNote({ value: '', clearable: true });

    expect(screen.queryByTestId('clear-note')).toBeNull();
  });

  it('never shows it unless asked to', async () => {
    await renderNote({ value: 'Exchange withdrawal' });

    expect(screen.queryByTestId('clear-note')).toBeNull();
  });
});

describe('NoteInput limit border', () => {
  const { error } = theme.lightColors ?? {};

  const renderNote = async (props: { value: string; limitBorder?: boolean }) =>
    await render(
      <TypesafeI18n locale="en">
        <ThemeProvider theme={theme}>
          <NoteInput editable maxLength={5} onChangeText={jest.fn()} {...props} />
        </ThemeProvider>
      </TypesafeI18n>,
    );

  const field = () => outerStyle(screen.toJSON());

  it('turns the border red at the limit, with no message', async () => {
    await renderNote({ value: '12345', limitBorder: true });

    expect(field().borderColor).toBe(error);
    expect(field().borderWidth).toBe(1);
    expect(screen.queryByText(/characters limit/)).toBeNull();
  });

  it('keeps the same border width, transparent, under the limit', async () => {
    await renderNote({ value: '1234', limitBorder: true });

    expect(field().borderColor).toBe('transparent');
    expect(field().borderWidth).toBe(1);
  });

  it('draws no border unless asked to', async () => {
    await renderNote({ value: '12345' });

    expect(field().borderWidth).toBeUndefined();
  });
});

describe('NoteInput focus callback', () => {
  it('tells the caller when the field is focused', async () => {
    const onFocus = jest.fn();
    await render(
      <TypesafeI18n locale="en">
        <ThemeProvider theme={theme}>
          <NoteInput editable value="" onChangeText={jest.fn()} onFocus={onFocus} />
        </ThemeProvider>
      </TypesafeI18n>,
    );

    await fireEvent(screen.getByTestId('add-note'), 'focus');

    expect(onFocus).toHaveBeenCalledTimes(1);
  });
});
