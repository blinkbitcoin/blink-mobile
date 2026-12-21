import TypesafeI18n from '@app/i18n/i18n-react';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import theme from '@app/rne-theme/theme';

import { ThemeProvider } from '@rn-vui/themed';
import { fireEvent, render } from '@testing-library/react-native';

// A TextInput that never attaches its ref leaves textInputRef.current null, the
// only way to reach the guard in focusTextInput.
jest.mock('react-native/Libraries/Components/TextInput/TextInput', () => {
  const RN = jest.requireActual<typeof import('react-native')>('react-native');
  const ReactNs = jest.requireActual<typeof import('react')>('react');
  const RefIgnoringTextInput = ({ testID }: { testID?: string }) =>
    ReactNs.createElement(RN.View, { testID });
  return { __esModule: true, default: RefIgnoringTextInput };
});

jest.mock('@app/components/atomic/blink-icon', () => ({
  BlinkIcon: () => null,
}));

import { NoteInput } from '@app/components/note-input/note-input';

loadLocale('en');

describe('NoteInput without a mounted text input', () => {
  it('does nothing when the note icon is pressed and there is no input to focus', async () => {
    const view = await render(
      <ThemeProvider theme={theme}>
        <TypesafeI18n locale="en">
          <NoteInput editable />
        </TypesafeI18n>
      </ThemeProvider>,
    );

    // The note icon's TouchableOpacity renders as an accessible host View with onClick.
    const touchables = view.container.queryAll(
      (node) =>
        node.type === 'View' &&
        node.props.accessible === true &&
        typeof node.props.onClick === 'function',
    );
    expect(touchables).toHaveLength(1);
    await expect(fireEvent.press(touchables[0])).resolves.not.toThrow();
    expect(view.getByTestId('add-note')).toBeTruthy();
  });
});
