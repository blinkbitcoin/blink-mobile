import { AMOUNT_BADGE_ANIMATION, AmountBadge } from '@app/components/amount-badge';
import { PendingAmountBadge } from '@app/components/pending-amount-badge';
import theme from '@app/rne-theme/theme';
import { ThemeProvider } from '@rn-vui/themed';
import { act, fireEvent, render } from '@testing-library/react-native';
import type React from 'react';
import type { TestInstance } from 'test-renderer';

jest.mock('@app/components/animations', () => ({
  useDropInOutAnimation: () => ({ opacity: 1, translateY: 0 }),
}));

/** The single host element carrying the given accessibility importance. */
const getByImportance = (container: TestInstance, importance: string) => {
  const matches = container.queryAll((node) => node.props.importantForAccessibility === importance);
  expect(matches).toHaveLength(1);
  return matches[0];
};

const renderBadge = async (ui: React.ReactElement) =>
  render(<ThemeProvider theme={theme}>{ui}</ThemeProvider>);

describe('AmountBadge', () => {
  it('renders a leading icon only when one is asked for', async () => {
    const { queryByTestId } = await renderBadge(
      <AmountBadge amountText="+$78.31" variant="pending" iconName="chain" />,
    );

    expect(queryByTestId('icon-chain')).toBeTruthy();

    const { queryByTestId: queryWithoutIcon } = await renderBadge(
      <AmountBadge amountText="+$78.31" variant="incoming" />,
    );

    expect(queryWithoutIcon('icon-chain')).toBeNull();
  });

  /** The whole point of #4120: the badge sits in a fixed-height slot, so an
   *  enlarged system font must truncate rather than overrun it. */
  it('caps font scaling and keeps the amount on one line', async () => {
    const { getByText } = await renderBadge(
      <AmountBadge amountText="+$1,234,567.89" variant="pending" iconName="chain" />,
    );

    const amount = getByText('+$1,234,567.89');
    expect(amount.props.maxFontSizeMultiplier).toBe(1.4);
    expect(amount.props.numberOfLines).toBe(1);
    expect(amount.props.ellipsizeMode).toBe('tail');
  });

  it('is not pressable without an onPress', async () => {
    const { getByLabelText } = await renderBadge(
      <AmountBadge amountText="+$1.00" variant="pending" />,
    );

    const badge = getByLabelText('+$1.00');
    expect(badge.props.accessibilityRole).toBe('text');
    expect(badge.props.accessibilityState?.disabled).toBe(true);
  });

  it('announces the accessibility label instead of the bare amount when given one', async () => {
    const { getByLabelText, queryByLabelText } = await renderBadge(
      <AmountBadge amountText="+$78.31" variant="pending" accessibilityLabel="+$78.31 pending" />,
    );

    expect(getByLabelText('+$78.31 pending')).toBeTruthy();
    expect(queryByLabelText('+$78.31')).toBeNull();
  });
});

describe('AmountBadge visibility', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('keeps the amount mounted for the exit animation, then unmounts it', async () => {
    const { queryByText, rerender } = await renderBadge(
      <AmountBadge amountText="+$5.00" variant="incoming" iconName="chain" />,
    );
    expect(queryByText('+$5.00')).toBeTruthy();

    await rerender(
      <ThemeProvider theme={theme}>
        <AmountBadge amountText="+$5.00" variant="incoming" iconName="chain" visible={false} />
      </ThemeProvider>,
    );

    // Hidden from accessibility while it animates out, so look past that.
    const hidden = { includeHiddenElements: true };
    await act(() => {
      jest.advanceTimersByTime(AMOUNT_BADGE_ANIMATION.durationOut - 1);
    });
    expect(queryByText('+$5.00', hidden)).toBeTruthy();

    await act(() => {
      jest.advanceTimersByTime(1);
    });
    expect(queryByText('+$5.00', hidden)).toBeNull();
  });

  it('cancels the pending unmount when it becomes visible again', async () => {
    const { queryByText, rerender } = await renderBadge(
      <AmountBadge amountText="+$5.00" variant="incoming" visible={false} />,
    );

    await rerender(
      <ThemeProvider theme={theme}>
        <AmountBadge amountText="+$5.00" variant="incoming" visible />
      </ThemeProvider>,
    );
    await act(() => {
      jest.advanceTimersByTime(AMOUNT_BADGE_ANIMATION.durationOut * 2);
    });

    expect(queryByText('+$5.00')).toBeTruthy();
  });

  it('hides itself from accessibility and disables presses while hidden', async () => {
    const onPress = jest.fn();
    const { getByTestId, container } = await renderBadge(
      <AmountBadge
        amountText="+$5.00"
        variant="pending"
        visible={false}
        onPress={onPress}
        testID="badge"
      />,
    );

    const badge = getByTestId('badge');
    expect(badge.props.accessibilityRole).toBe('button');
    expect(badge.props.accessibilityState?.disabled).toBe(true);
    await fireEvent.press(badge);
    expect(onPress).not.toHaveBeenCalled();

    const animated = getByImportance(container, 'no-hide-descendants');
    expect(animated.props.accessibilityElementsHidden).toBe(true);
  });

  it('is exposed to accessibility while visible', async () => {
    const { container } = await renderBadge(<AmountBadge amountText="+$5.00" variant="pending" />);

    const animated = getByImportance(container, 'auto');
    expect(animated.props.accessibilityElementsHidden).toBe(false);
  });

  it('colours incoming amounts green and others grey', async () => {
    const { getByText } = await renderBadge(<AmountBadge amountText="+$1.00" variant="incoming" />);
    const { getByText: getOutgoing } = await renderBadge(
      <AmountBadge amountText="-$1.00" variant="outgoing" />,
    );

    expect(getByText('+$1.00').props.style.color).toBe(theme.lightColors?.staticSuccess);
    expect(getOutgoing('-$1.00').props.style.color).toBe(theme.lightColors?.textMuted);
  });
});

describe('PendingAmountBadge', () => {
  it('renders the chain icon and carries its press action', async () => {
    const onPress = jest.fn();
    const { getByTestId } = await renderBadge(
      <PendingAmountBadge amountText="+$78.31" onPress={onPress} />,
    );

    const badge = getByTestId('pending-receive-badge');
    expect(getByTestId('icon-chain')).toBeTruthy();

    await fireEvent.press(badge);
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});
