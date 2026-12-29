import { PasswordInput } from '@app/components/password-input';
import { fireEvent, render } from '@testing-library/react-native';
import type { TestInstance } from 'test-renderer';
import { ContextForScreen } from '../../../__tests__/screens/helper';

/** BlinkIcon tags its host output `icon-<name>`; these are the icons rendered, in tree order. */
const ICON_TEST_ID = /^icon-/;
const iconNames = (icons: TestInstance[]) =>
  icons.map((icon) => String(icon.props.testID).replace(ICON_TEST_ID, ''));

describe('PasswordInput', () => {
  const defaultProps = {
    label: 'Password',
    value: '',
    onChangeText: jest.fn(),
    placeholder: 'Enter password',
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('renders label and placeholder', async () => {
    const { getByText, getByPlaceholderText } = await render(
      <ContextForScreen>
        <PasswordInput {...defaultProps} />
      </ContextForScreen>,
    );

    expect(getByText('Password')).toBeTruthy();
    expect(getByPlaceholderText('Enter password')).toBeTruthy();
  });

  it('calls onChangeText when typing', async () => {
    const onChangeText = jest.fn();
    const { getByPlaceholderText } = await render(
      <ContextForScreen>
        <PasswordInput {...defaultProps} onChangeText={onChangeText} />
      </ContextForScreen>,
    );

    await fireEvent.changeText(getByPlaceholderText('Enter password'), 'mypassword');
    expect(onChangeText).toHaveBeenCalledWith('mypassword');
  });

  it('renders error text when error prop is provided', async () => {
    const { getByText } = await render(
      <ContextForScreen>
        <PasswordInput {...defaultProps} error="Too short" />
      </ContextForScreen>,
    );

    expect(getByText('Too short')).toBeTruthy();
  });

  it('does not render error text when no error', async () => {
    const { queryByText } = await render(
      <ContextForScreen>
        <PasswordInput {...defaultProps} />
      </ContextForScreen>,
    );

    expect(queryByText('Too short')).toBeNull();
  });

  it('calls onBlur when the input loses focus', async () => {
    const onBlur = jest.fn();
    const { getByPlaceholderText } = await render(
      <ContextForScreen>
        <PasswordInput {...defaultProps} onBlur={onBlur} />
      </ContextForScreen>,
    );

    await fireEvent(getByPlaceholderText('Enter password'), 'blur');
    expect(onBlur).toHaveBeenCalledTimes(1);
  });

  it('is read out by a name of its own when it is given one', async () => {
    const { getByLabelText, getByText, queryByLabelText } = await render(
      <ContextForScreen>
        <PasswordInput {...defaultProps} accessibilityLabel="Encryption password" />
      </ContextForScreen>,
    );

    expect(getByText('Password')).toBeTruthy();
    expect(getByLabelText('Encryption password')).toBeTruthy();
    expect(queryByLabelText('Password')).toBeNull();
  });

  it('hides the password and shows the eye icon by default', async () => {
    const { getByLabelText, getAllByTestId } = await render(
      <ContextForScreen>
        <PasswordInput {...defaultProps} value="secret" />
      </ContextForScreen>,
    );

    expect(getByLabelText('Password').props.secureTextEntry).toBe(true);
    expect(iconNames(getAllByTestId(ICON_TEST_ID))).toEqual(['eye']);
  });

  it('toggles the password visibility each time the eye button is pressed', async () => {
    const { getByLabelText, getAllByTestId } = await render(
      <ContextForScreen>
        <PasswordInput {...defaultProps} value="secret" />
      </ContextForScreen>,
    );

    await fireEvent.press(getAllByTestId(ICON_TEST_ID)[0]);
    expect(getByLabelText('Password').props.secureTextEntry).toBe(false);
    expect(iconNames(getAllByTestId(ICON_TEST_ID))[0]).toBe('eye-slash');

    await fireEvent.press(getAllByTestId(ICON_TEST_ID)[0]);
    expect(getByLabelText('Password').props.secureTextEntry).toBe(true);
    expect(iconNames(getAllByTestId(ICON_TEST_ID))[0]).toBe('eye');
  });

  it('shows a warning icon next to the error text', async () => {
    const { getAllByTestId } = await render(
      <ContextForScreen>
        <PasswordInput {...defaultProps} error="Too short" />
      </ContextForScreen>,
    );

    expect(iconNames(getAllByTestId(ICON_TEST_ID))).toEqual(['eye', 'warning-circle']);
  });

  it('does not take typing while disabled', async () => {
    const onChangeText = jest.fn();
    const { getByPlaceholderText } = await render(
      <ContextForScreen>
        <PasswordInput {...defaultProps} onChangeText={onChangeText} disabled />
      </ContextForScreen>,
    );

    await fireEvent.changeText(getByPlaceholderText('Enter password'), 'mypassword');
    expect(onChangeText).not.toHaveBeenCalled();
  });
});
