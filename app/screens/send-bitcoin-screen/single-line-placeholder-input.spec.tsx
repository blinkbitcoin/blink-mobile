import { SingleLinePlaceholderInput } from '@app/screens/send-bitcoin-screen/single-line-placeholder-input';
import { render, screen } from '@testing-library/react-native';
import { createRef } from 'react';
import { StyleSheet, type TextInputInstance } from 'react-native';

const PLACEHOLDER = 'Felhasználónév, fizetési kérelem vagy cím';
const inputStyle = StyleSheet.create({ input: { fontSize: 18, marginLeft: 10 } }).input;

describe('SingleLinePlaceholderInput', () => {
  it('draws the placeholder on one line, cut off at the end', async () => {
    await render(
      <SingleLinePlaceholderInput
        testID="input"
        placeholder={PLACEHOLDER}
        placeholderTextColor="#999999"
        style={inputStyle}
        value=""
      />,
    );

    const placeholder = screen.getByText(PLACEHOLDER);
    expect(placeholder.props.numberOfLines).toBe(1);
    expect(placeholder.props.ellipsizeMode).toBe('tail');
    expect(StyleSheet.flatten(placeholder.props.style)).toMatchObject({
      fontSize: 18,
      color: '#999999',
    });
    expect(screen.getByTestId('input').props.placeholder).toBeUndefined();
  });

  it('hides the placeholder once there is a value', async () => {
    await render(<SingleLinePlaceholderInput placeholder={PLACEHOLDER} value="alice" />);

    expect(screen.queryByText(PLACEHOLDER)).toBeNull();
  });

  it('forwards the ref to the TextInput', async () => {
    const ref = createRef<TextInputInstance>();
    await render(<SingleLinePlaceholderInput ref={ref} placeholder={PLACEHOLDER} />);

    expect(ref.current).not.toBeNull();
    expect(typeof ref.current?.focus).toBe('function');
  });
});
