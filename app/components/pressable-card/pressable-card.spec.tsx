import { PressableCard } from '@app/components/pressable-card';
import { fireEvent, render } from '@testing-library/react-native';
import { Animated, Text } from 'react-native';

describe('PressableCard', () => {
  let timing: jest.SpyInstance;
  let start: jest.Mock;

  beforeEach(() => {
    start = jest.fn();
    timing = jest
      .spyOn(Animated, 'timing')
      .mockImplementation(() => ({ start }) as unknown as Animated.CompositeAnimation);
  });

  afterEach(() => {
    timing.mockRestore();
  });

  it('renders its children', async () => {
    const { getByText } = await render(
      <PressableCard onPress={jest.fn()}>
        <Text>Card content</Text>
      </PressableCard>,
    );

    expect(getByText('Card content')).toBeTruthy();
  });

  it('shrinks the card to 95% over 200ms when pressed in, without firing onPress', async () => {
    const onPress = jest.fn();
    const { getByText } = await render(
      <PressableCard onPress={onPress}>
        <Text>Card content</Text>
      </PressableCard>,
    );

    await fireEvent(getByText('Card content'), 'pressIn');

    expect(onPress).not.toHaveBeenCalled();
    expect(timing).toHaveBeenCalledTimes(1);
    expect(timing).toHaveBeenCalledWith(
      expect.any(Animated.Value),
      expect.objectContaining({ toValue: 0.95, duration: 200, useNativeDriver: true }),
    );
    expect(start).toHaveBeenCalledTimes(1);
  });

  it('fires onPress on release and springs back to full size over 100ms', async () => {
    const onPress = jest.fn();
    const { getByText } = await render(
      <PressableCard onPress={onPress}>
        <Text>Card content</Text>
      </PressableCard>,
    );

    await fireEvent(getByText('Card content'), 'pressOut');

    expect(onPress).toHaveBeenCalledTimes(1);
    expect(timing).toHaveBeenCalledWith(
      expect.any(Animated.Value),
      expect.objectContaining({ toValue: 1, duration: 100, useNativeDriver: true }),
    );
    expect(start).toHaveBeenCalledTimes(1);
  });

  it('animates the same scale value it renders with', async () => {
    const { getByText } = await render(
      <PressableCard onPress={jest.fn()}>
        <Text>Card content</Text>
      </PressableCard>,
    );

    await fireEvent(getByText('Card content'), 'pressIn');
    await fireEvent(getByText('Card content'), 'pressOut');

    const [[inValue], [outValue]] = timing.mock.calls;
    expect(inValue).toBe(outValue);
  });
});
