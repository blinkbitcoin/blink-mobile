import { GaloyIcon } from '@app/components/atomic/galoy-icon';
import { PasswordInput } from '@app/components/password-input';
import { fireEvent, render } from '@testing-library/react-native';
import { ContextForScreen } from '../../../__tests__/screens/helper';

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

  it('renders label and placeholder', () => {
    const { getByText, getByPlaceholderText } = render(
      <ContextForScreen>
        <PasswordInput {...defaultProps} />
      </ContextForScreen>,
    );

    expect(getByText('Password')).toBeTruthy();
    expect(getByPlaceholderText('Enter password')).toBeTruthy();
  });

  it('calls onChangeText when typing', () => {
    const onChangeText = jest.fn();
    const { getByPlaceholderText } = render(
      <ContextForScreen>
        <PasswordInput {...defaultProps} onChangeText={onChangeText} />
      </ContextForScreen>,
    );

    fireEvent.changeText(getByPlaceholderText('Enter password'), 'mypassword');
    expect(onChangeText).toHaveBeenCalledWith('mypassword');
  });

  it('renders error text when error prop is provided', () => {
    const { getByText } = render(
      <ContextForScreen>
        <PasswordInput {...defaultProps} error="Too short" />
      </ContextForScreen>,
    );

    expect(getByText('Too short')).toBeTruthy();
  });

  it('does not render error text when no error', () => {
    const { queryByText } = render(
      <ContextForScreen>
        <PasswordInput {...defaultProps} />
      </ContextForScreen>,
    );

    expect(queryByText('Too short')).toBeNull();
  });

  it('calls onBlur when the input loses focus', () => {
    const onBlur = jest.fn();
    const { getByPlaceholderText } = render(
      <ContextForScreen>
        <PasswordInput {...defaultProps} onBlur={onBlur} />
      </ContextForScreen>,
    );

    fireEvent(getByPlaceholderText('Enter password'), 'blur');
    expect(onBlur).toHaveBeenCalledTimes(1);
  });

  it('hides the password and shows the eye icon by default', () => {
    const { getByLabelText, UNSAFE_getAllByType: getAllByType } = render(
      <ContextForScreen>
        <PasswordInput {...defaultProps} value="secret" />
      </ContextForScreen>,
    );

    expect(getByLabelText('Password').props.secureTextEntry).toBe(true);
    expect(getAllByType(GaloyIcon).map((icon) => icon.props.name)).toEqual(['eye']);
  });

  it('toggles the password visibility each time the eye button is pressed', () => {
    const { getByLabelText, UNSAFE_getAllByType: getAllByType } = render(
      <ContextForScreen>
        <PasswordInput {...defaultProps} value="secret" />
      </ContextForScreen>,
    );

    fireEvent.press(getAllByType(GaloyIcon)[0]);
    expect(getByLabelText('Password').props.secureTextEntry).toBe(false);
    expect(getAllByType(GaloyIcon)[0].props.name).toBe('eye-slash');

    fireEvent.press(getAllByType(GaloyIcon)[0]);
    expect(getByLabelText('Password').props.secureTextEntry).toBe(true);
    expect(getAllByType(GaloyIcon)[0].props.name).toBe('eye');
  });

  it('shows a warning icon next to the error text', () => {
    const { UNSAFE_getAllByType: getAllByType } = render(
      <ContextForScreen>
        <PasswordInput {...defaultProps} error="Too short" />
      </ContextForScreen>,
    );

    expect(getAllByType(GaloyIcon).map((icon) => icon.props.name)).toEqual([
      'eye',
      'warning-circle',
    ]);
  });
});
