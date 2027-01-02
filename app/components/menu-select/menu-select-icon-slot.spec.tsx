import { MenuSelect, MenuSelectItem } from '@app/components/menu-select';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import React from 'react';
import { Pressable, Text as RNText, StyleSheet, View } from 'react-native';

jest.mock('@app/components/atomic/blink-icon', () => ({
  BlinkIcon: ({ name, ...props }: { name: string }) => (
    <View {...props} testID={`blink-icon-${name}`} />
  ),
}));

jest.mock('@rn-vui/themed', () => {
  const colors = { success: '#00AA00' };
  const ListItem = ({ children, onPress }: { children: React.ReactNode; onPress: () => void }) => (
    <Pressable testID="menu-select-row" onPress={onPress}>
      {children}
    </Pressable>
  );
  ListItem.Title = function Title({ children }: { children: React.ReactNode }) {
    return <RNText>{children}</RNText>;
  };
  return {
    ListItem,
    useTheme: () => ({ theme: { colors } }),
    makeStyles:
      (factory: (theme: { colors: typeof colors }, props: object) => object) => (props: object) =>
        factory({ colors }, props),
  };
});

const spinners = () => screen.container.queryAll((node) => node.type === 'ActivityIndicator');

const labels = { usd: 'USD', eur: 'EUR' };

/** The parent's value flips before onChange resolves, the way the Apollo cache write
 *  re-renders the display currency screen while the mutation promise is still pending. */
const Harness: React.FC<{ pending: Promise<void> }> = ({ pending }) => {
  const [value, setValue] = React.useState('USD');
  const onChange = (next: string) => {
    setValue(next);
    return pending;
  };
  return (
    <MenuSelect value={value} onChange={onChange}>
      <MenuSelectItem value="USD">{labels.usd}</MenuSelectItem>
      <MenuSelectItem value="EUR">{labels.eur}</MenuSelectItem>
    </MenuSelect>
  );
};

describe('MenuSelect item icon', () => {
  it('never shows the spinner and the checkmark together while a change is pending', async () => {
    let resolve: () => void = () => {};
    const pending = new Promise<void>((r) => {
      resolve = r;
    });
    const { getAllByTestId, queryAllByTestId } = await render(<Harness pending={pending} />);

    /** Not awaited: the press settles only once onChange does. */
    const press = fireEvent.press(getAllByTestId('menu-select-row')[1]);

    await waitFor(() => expect(spinners()).toHaveLength(1));
    expect(queryAllByTestId('blink-icon-check-circle')).toHaveLength(0);

    await act(async () => {
      resolve();
      await pending;
      await press;
    });

    expect(spinners()).toHaveLength(0);
    expect(queryAllByTestId('blink-icon-check-circle')).toHaveLength(1);
  });

  it("keeps the icon slot a fixed 18x18 square so the row height can't change", async () => {
    const { getByTestId } = await render(<Harness pending={Promise.resolve()} />);

    let iconSlot = getByTestId('blink-icon-check-circle').parent;
    while (iconSlot && !iconSlot.props.style) iconSlot = iconSlot.parent;
    expect(StyleSheet.flatten(iconSlot?.props.style)).toMatchObject({
      width: 18,
      height: 18,
    });
  });
});
