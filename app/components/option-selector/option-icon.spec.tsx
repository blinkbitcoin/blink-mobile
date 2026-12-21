import { OptionIcon } from '@app/components/option-selector/option-icon';
import { render } from '@testing-library/react-native';
import { View } from 'react-native';

jest.mock('@rn-vui/themed', () => ({
  useTheme: () => ({
    theme: { colors: { accent: 'primary-color', textDisabled: 'grey3-color' } },
  }),
  // Run the real style factory so the module's styles are what get asserted
  makeStyles: (factory: () => Record<string, object>) => () => factory(),
}));

jest.mock('@app/components/atomic/blink-icon', () => ({
  BlinkIcon: ({ name, size, color }: { name: string; size: number; color: string }) => (
    <View
      testID={`blink-icon-${name}`}
      accessibilityHint={color}
      accessibilityLabel={String(size)}
    />
  ),
}));

describe('OptionIcon', () => {
  it('renders nothing when no icon is given', async () => {
    const { toJSON } = await render(<OptionIcon isSelected={true} />);

    expect(toJSON()).toBeNull();
  });

  it('renders the icon at size 24 in the primary colour when selected', async () => {
    const { getByTestId } = await render(<OptionIcon icon="check" isSelected={true} />);

    const icon = getByTestId('blink-icon-check');
    expect(icon.props.accessibilityHint).toBe('primary-color');
    expect(icon.props.accessibilityLabel).toBe('24');
  });

  it('renders the icon in grey when not selected', async () => {
    const { getByTestId } = await render(<OptionIcon icon="check" isSelected={false} />);

    expect(getByTestId('blink-icon-check').props.accessibilityHint).toBe('grey3-color');
  });

  it('wraps the icon in the styled container', async () => {
    const { toJSON } = await render(<OptionIcon icon="check" isSelected={false} />);

    expect(toJSON()).toMatchObject({
      type: 'View',
      props: {
        style: { marginLeft: 16, alignItems: 'center', justifyContent: 'center' },
      },
    });
  });
});
