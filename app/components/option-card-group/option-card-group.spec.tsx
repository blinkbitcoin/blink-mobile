import { BlinkIcon } from '@app/components/atomic/blink-icon';
import { type OptionCard, OptionCardGroup } from '@app/components/option-card-group';
import { fireEvent, render } from '@testing-library/react-native';
import React from 'react';

const mockCardDefaultBg = '#1d1d1d';
const mockCardSelectedBg = '#2B2B2B';
const mockPrimary = '#fc5805';

jest.mock('@rn-vui/themed', () => ({
  makeStyles: (fn: (args: { colors: Record<string, string> }) => Record<string, object>) => () =>
    fn({
      colors: {
        accent: '#fc5805',
        textMuted: '#949494',
        surfaceInteractive: '#1d1d1d',
        surfacePressed: '#2B2B2B',
        textOnBackground: '#000',
      },
    }),
  Text: ({ children, ...props }: { children: React.ReactNode }) =>
    React.createElement('Text', props, children),
}));

jest.mock('@app/components/atomic/blink-icon', () => ({
  BlinkIcon: jest.fn(() => React.createElement('View', { testID: 'blink-icon' })),
}));

jest.mock('@app/utils/testProps', () => ({
  testProps: (id: string) => ({ testID: id }),
}));

const options: OptionCard[] = [
  {
    key: 'first',
    icon: 'cloud',
    title: 'First option',
    description: 'First description',
    testID: 'first-option',
  },
  {
    key: 'second',
    icon: 'key-outline',
    title: 'Second option',
    description: 'Second description',
    testID: 'second-option',
  },
];

describe('OptionCardGroup', () => {
  it("renders every option's title and description", async () => {
    const { getByText } = await render(
      <OptionCardGroup options={options} selectedKey={null} onSelect={jest.fn()} />,
    );

    expect(getByText('First option')).toBeTruthy();
    expect(getByText('First description')).toBeTruthy();
    expect(getByText('Second option')).toBeTruthy();
    expect(getByText('Second description')).toBeTruthy();
  });

  it("calls onSelect with the tapped option's key", async () => {
    const onSelect = jest.fn();
    const { getByTestId } = await render(
      <OptionCardGroup options={options} selectedKey={null} onSelect={onSelect} />,
    );

    await fireEvent.press(getByTestId('second-option'));

    expect(onSelect).toHaveBeenCalledWith('second');
  });

  it('applies the default background to unselected cards', async () => {
    const { getByTestId } = await render(
      <OptionCardGroup options={options} selectedKey={null} onSelect={jest.fn()} />,
    );

    expect(getByTestId('first-option').props.style).toEqual(
      expect.arrayContaining([expect.objectContaining({ backgroundColor: mockCardDefaultBg })]),
    );
  });

  it('highlights the selected card with the primary border and selected background', async () => {
    const { getByTestId } = await render(
      <OptionCardGroup options={options} selectedKey="first" onSelect={jest.fn()} />,
    );

    expect(getByTestId('first-option').props.style).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          backgroundColor: mockCardSelectedBg,
          borderColor: mockPrimary,
        }),
      ]),
    );
  });

  it('renders an option without a testID', async () => {
    const untagged: OptionCard[] = [
      { key: 'only', icon: 'cloud', title: 'Only', description: 'No testID' },
    ];

    const { getByText } = await render(
      <OptionCardGroup options={untagged} selectedKey={null} onSelect={jest.fn()} />,
    );

    expect(getByText('Only')).toBeTruthy();
  });

  it('renders icons at the 20px default size', async () => {
    const blinkIconMock = BlinkIcon as unknown as jest.Mock;
    blinkIconMock.mockClear();

    await render(<OptionCardGroup options={options} selectedKey={null} onSelect={jest.fn()} />);

    const iconProps = blinkIconMock.mock.calls.map((call) => call[0]);
    expect(iconProps).toEqual([
      expect.objectContaining({ name: 'cloud', size: 20 }),
      expect.objectContaining({ name: 'key-outline', size: 20 }),
    ]);
  });

  it('honors a per-card icon size over the default', async () => {
    const blinkIconMock = BlinkIcon as unknown as jest.Mock;
    blinkIconMock.mockClear();

    const sized: OptionCard[] = [{ ...options[0], iconSize: 32 }];
    await render(<OptionCardGroup options={sized} selectedKey={null} onSelect={jest.fn()} />);

    expect(blinkIconMock.mock.calls[0][0]).toEqual(
      expect.objectContaining({ name: 'cloud', size: 32 }),
    );
  });
});
