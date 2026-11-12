import { UnseenTxAmountBadge } from '@app/components/unseen-tx-amount-badge';
import { fireEvent, render } from '@testing-library/react-native';
import type * as React from 'react';
import { Text as ReactNativeText } from 'react-native';

jest.mock('@app/components/animations', () => {
  return {
    useDropInOutAnimation: () => ({ opacity: 1, translateY: 0 }),
  };
});

type RnThemedTextProps = React.ComponentProps<typeof ReactNativeText>;

type MakeStylesFn = (
  theme: {
    colors: {
      textMuted: string;
      staticSuccess: string;
    };
  },
  props: unknown,
) => Record<string, unknown>;

jest.mock('@rn-vui/themed', () => {
  return {
    Text: (props: RnThemedTextProps) => <ReactNativeText {...props} />,
    makeStyles: (stylesFn: MakeStylesFn) => (props: unknown) =>
      stylesFn(
        {
          colors: {
            textMuted: 'textMuted',
            staticSuccess: 'green',
          },
        },
        props,
      ),
  };
});

describe('UnseenTxAmountBadge', () => {
  it('renders the amount text when visible', async () => {
    const { getByText } = await render(
      <UnseenTxAmountBadge amountText={'+USD 5'} visible={true} />,
    );

    expect(getByText('+USD 5')).toBeTruthy();
  });

  it('does not render text when not visible', async () => {
    const { queryByText } = await render(
      <UnseenTxAmountBadge amountText={'+USD 5'} visible={false} />,
    );

    expect(queryByText('+USD 5')).toBeNull();
  });

  it('calls onPress when pressed', async () => {
    const onPress = jest.fn();

    const { getByLabelText } = await render(
      <UnseenTxAmountBadge amountText={'+USD 5'} visible={true} onPress={onPress} />,
    );

    await fireEvent.press(getByLabelText('+USD 5'));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('uses outgoing styling when isOutgoing is true', async () => {
    const { getByText: getByTextOutgoing } = await render(
      <UnseenTxAmountBadge amountText={'-BTC 1'} visible={true} isOutgoing={true} />,
    );

    expect(getByTextOutgoing('-BTC 1')).toHaveStyle({ color: 'textMuted' });

    const { getByText: getByTextIncoming } = await render(
      <UnseenTxAmountBadge amountText={'+BTC 1'} visible={true} isOutgoing={false} />,
    );

    expect(getByTextIncoming('+BTC 1')).toHaveStyle({ color: 'green' });
  });

  it('is visible and incoming when only the amount is given', async () => {
    const { getByText } = await render(<UnseenTxAmountBadge amountText={'+USD 7'} />);

    expect(getByText('+USD 7')).toHaveStyle({ color: 'green' });
  });
});
