import { TouchableHighlight } from '@app/utils/touchable-wrapper';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

describe('TouchableHighlight', () => {
  it('renders its children', async () => {
    await render(
      <TouchableHighlight>
        <Text>Tap me</Text>
      </TouchableHighlight>,
    );

    expect(screen.getByText('Tap me')).toBeTruthy();
  });

  it('forwards onPress to the React Native TouchableHighlight', async () => {
    const onPress = jest.fn();
    await render(
      <TouchableHighlight onPress={onPress} testID="wrapper">
        <Text>Tap me</Text>
      </TouchableHighlight>,
    );

    await fireEvent.press(screen.getByText('Tap me'));

    expect(onPress).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('wrapper')).toBeTruthy();
  });

  it('does not fire onPress when disabled', async () => {
    const onPress = jest.fn();
    await render(
      <TouchableHighlight onPress={onPress} disabled>
        <Text>Tap me</Text>
      </TouchableHighlight>,
    );

    await fireEvent.press(screen.getByText('Tap me'));

    expect(onPress).not.toHaveBeenCalled();
  });

  it('passes accessibility props through', async () => {
    await render(
      <TouchableHighlight accessibilityLabel="Primary action">
        <Text>Tap me</Text>
      </TouchableHighlight>,
    );

    expect(screen.getByLabelText('Primary action')).toBeTruthy();
  });
});
