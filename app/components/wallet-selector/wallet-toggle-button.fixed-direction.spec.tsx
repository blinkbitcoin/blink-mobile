import { WalletToggleButton } from '@app/components/wallet-selector';
import { render } from '@testing-library/react-native';
import type React from 'react';

import { ContextForScreen } from '../../../__tests__/screens/helper';

const mockBlinkIcon = jest.fn();
jest.mock('@app/components/atomic/blink-icon', () => ({
  BlinkIcon: (props: { name: string; color: string }) => {
    mockBlinkIcon(props);
    return null;
  },
}));

const buttonWith = (props: Partial<React.ComponentProps<typeof WalletToggleButton>>) =>
  render(
    <ContextForScreen>
      <WalletToggleButton
        loading={false}
        disabled={false}
        onPress={jest.fn()}
        testID="toggle"
        {...props}
      />
    </ContextForScreen>,
  );

describe('WalletToggleButton', () => {
  beforeEach(() => {
    mockBlinkIcon.mockClear();
  });

  it('offers the flip', async () => {
    await buttonWith({});

    expect(mockBlinkIcon).toHaveBeenCalledWith(expect.objectContaining({ name: 'transfer' }));
  });

  it('shows the one direction a top-up of the card moves in, without the flip', async () => {
    const { getByTestId } = await buttonWith({ isDirectionFixed: true, disabled: true });

    expect(mockBlinkIcon).toHaveBeenCalledWith(expect.objectContaining({ name: 'arrow-down' }));
    expect(getByTestId('toggle')).toBeDisabled();
  });

  it('keeps its own grey for a fixed direction, unlike a flip turned off', async () => {
    const fixed = await buttonWith({ isDirectionFixed: true, disabled: true });
    const fixedStyle = fixed.getByTestId('toggle').props.style;
    await fixed.unmount();
    const off = await buttonWith({ disabled: true });
    const offStyle = off.getByTestId('toggle').props.style;

    expect(fixedStyle).not.toEqual(offStyle);
  });
});
