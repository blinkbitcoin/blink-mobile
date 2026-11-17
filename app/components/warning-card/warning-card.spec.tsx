// biome-ignore-all lint/correctness/noReactNativeRawText: WarningCard wraps its string children in its own Text (as its callers rely on); wrapping them here would nest a second Text and test a different tree, e.g. numberOfLines would no longer sit on the matched node
import { WarningCard } from '@app/components/warning-card';
import { fireEvent, render } from '@testing-library/react-native';
import type React from 'react';
import { Animated, Text as RNText, View } from 'react-native';

jest.mock('@rn-vui/themed', () => {
  const colors = {
    warning: '#E18E02',
    surfaceInteractive: '#ECECEE',
    surfaceStatic: '#F2F2F2',
  };
  return {
    Text: (props: React.ComponentProps<typeof RNText>) => <RNText {...props} />,
    useTheme: () => ({ theme: { colors } }),
    makeStyles: (styles: (theme: { colors: typeof colors }) => Record<string, object>) => () =>
      styles({ colors }),
  };
});

jest.mock('@app/components/atomic/blink-icon', () => ({
  BlinkIcon: ({ name }: { name: string; size: number; color: string }) => (
    <View testID={`blink-icon-${name}`}>
      <RNText>{name}</RNText>
    </View>
  ),
}));

const extraStyle = { marginTop: 4 };

describe('WarningCard', () => {
  describe('rendering', () => {
    it('renders the title', async () => {
      const { getByText } = await render(<WarningCard title="Do not share this" />);

      expect(getByText('Do not share this')).toBeTruthy();
    });

    it('renders body children', async () => {
      const { getByText } = await render(<WarningCard>Some helpful body text</WarningCard>);

      expect(getByText('Some helpful body text')).toBeTruthy();
    });

    it('renders both title and body', async () => {
      const { getByText } = await render(<WarningCard title="Heading">Body</WarningCard>);

      expect(getByText('Heading')).toBeTruthy();
      expect(getByText('Body')).toBeTruthy();
    });
  });

  describe('warning affordance', () => {
    it('shows the warning icon next to the title', async () => {
      const { getByTestId } = await render(<WarningCard title="Warning title" />);

      expect(getByTestId('blink-icon-warning')).toBeTruthy();
    });

    it('shows the warning icon next to the body when there is no title', async () => {
      const { getByTestId } = await render(<WarningCard>Body only</WarningCard>);

      expect(getByTestId('blink-icon-warning')).toBeTruthy();
    });

    it('shows a single warning icon when both title and body are present', async () => {
      const { getAllByTestId } = await render(<WarningCard title="Heading">Body</WarningCard>);

      expect(getAllByTestId('blink-icon-warning')).toHaveLength(1);
    });
  });

  describe('press behavior', () => {
    it('calls onPress when pressed', async () => {
      const onPress = jest.fn();
      const { getByText } = await render(<WarningCard onPress={onPress}>Tap me</WarningCard>);

      await fireEvent.press(getByText('Tap me'));

      expect(onPress).toHaveBeenCalledTimes(1);
    });

    it('does not crash when rendered without onPress', async () => {
      const { toJSON } = await render(<WarningCard title="Static card" />);

      expect(toJSON()).toBeTruthy();
    });

    it('shrinks the card while pressed and restores it on release', async () => {
      const start = jest.fn();
      const timingSpy = jest
        .spyOn(Animated, 'timing')
        .mockReturnValue({ start } as unknown as Animated.CompositeAnimation);
      const { getByText } = await render(<WarningCard onPress={jest.fn()}>Tap me</WarningCard>);

      await fireEvent(getByText('Tap me'), 'pressIn');

      expect(timingSpy).toHaveBeenLastCalledWith(
        expect.any(Animated.Value),
        expect.objectContaining({ toValue: 0.95, duration: 200, useNativeDriver: true }),
      );
      expect(start).toHaveBeenCalledTimes(1);

      await fireEvent(getByText('Tap me'), 'pressOut');

      expect(timingSpy).toHaveBeenLastCalledWith(
        expect.any(Animated.Value),
        expect.objectContaining({ toValue: 1, duration: 100, useNativeDriver: true }),
      );
      expect(start).toHaveBeenCalledTimes(2);
      timingSpy.mockRestore();
    });
  });

  describe('card surface', () => {
    it('uses the static background and a warning border when not pressable', async () => {
      const { toJSON } = await render(<WarningCard style={extraStyle}>Body</WarningCard>);
      const root = toJSON() as unknown as { props: { style: object } };

      expect(root.props.style).toEqual([
        { borderRadius: 12, padding: 14, borderWidth: 1, borderColor: '#E18E02' },
        { backgroundColor: '#F2F2F2' },
        { marginTop: 4 },
      ]);
    });

    it('uses the active background when pressable', async () => {
      const { getByText, toJSON } = await render(
        <WarningCard onPress={jest.fn()} style={extraStyle}>
          Tap me
        </WarningCard>,
      );

      expect(getByText('Tap me')).toBeTruthy();
      expect(JSON.stringify(toJSON())).toContain('"backgroundColor":"#ECECEE"');
      expect(JSON.stringify(toJSON())).not.toContain('"backgroundColor":"#F2F2F2"');
    });
  });

  describe('empty content', () => {
    it('renders neither title nor body when both are missing', async () => {
      const { queryByTestId } = await render(<WarningCard />);

      expect(queryByTestId('blink-icon-warning')).toBeNull();
    });
  });

  describe('body text', () => {
    it('passes numberOfLines to the body and ellipsizes at the tail', async () => {
      const { getByText } = await render(<WarningCard numberOfLines={3}>Long body</WarningCard>);

      expect(getByText('Long body').props.numberOfLines).toBe(3);
      expect(getByText('Long body').props.ellipsizeMode).toBe('tail');
    });
  });
});
