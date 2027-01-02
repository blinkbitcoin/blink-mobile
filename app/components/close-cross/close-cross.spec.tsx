import { CloseCross } from '@app/components/close-cross';
import { fireEvent, render } from '@testing-library/react-native';
import { View } from 'react-native';

jest.mock('@app/components/atomic/blink-icon', () => ({
  BlinkIcon: ({ name, ...props }: { name: string }) => (
    <View {...props} testID={`blink-icon-${name}`} />
  ),
}));

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({ LL: { common: { close: () => 'Close' } } }),
}));

describe('CloseCross', () => {
  it('renders a large close icon in the given color', async () => {
    const { getByTestId } = await render(<CloseCross onPress={jest.fn()} color="#123456" />);

    const icon = getByTestId('blink-icon-close');
    expect(icon.props.size).toBe(72);
    expect(icon.props.color).toBe('#123456');
  });

  it('calls onPress when the icon is pressed', async () => {
    const onPress = jest.fn();
    const { getByTestId } = await render(<CloseCross onPress={onPress} color="red" />);

    await fireEvent.press(getByTestId('blink-icon-close'));

    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('is named Close, so a screen reader or an E2E flow can find it', async () => {
    const onPress = jest.fn();
    const { getByLabelText } = await render(<CloseCross onPress={onPress} color="red" />);

    await fireEvent.press(getByLabelText('Close'));

    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('pins the icon to the top right corner', async () => {
    const { getByTestId } = await render(<CloseCross onPress={jest.fn()} color="red" />);

    let container = getByTestId('blink-icon-close').parent;
    while (container && !container.props.style?.position) container = container.parent;

    expect(container?.props.style).toEqual(
      expect.objectContaining({ position: 'absolute', right: 8, top: 16 }),
    );
  });
});
