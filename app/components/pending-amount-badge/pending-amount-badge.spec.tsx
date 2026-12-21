import { PendingAmountBadge } from '@app/components/pending-amount-badge';
import { fireEvent, render } from '@testing-library/react-native';
import { ContextForScreen } from '../../../__tests__/screens/helper';

// The real AmountBadge still renders; the wrapper only records the props it is handed.
const mockAmountBadgeProps = jest.fn();
jest.mock('@app/components/amount-badge', () => {
  const ReactActual = jest.requireActual('react');
  const actual = jest.requireActual('@app/components/amount-badge');
  return {
    ...actual,
    AmountBadge: (props: object) => {
      mockAmountBadgeProps(props);
      return ReactActual.createElement(actual.AmountBadge, props);
    },
  };
});

const amountBadgeProps = () => mockAmountBadgeProps.mock.lastCall?.[0];

describe('PendingAmountBadge', () => {
  beforeEach(() => mockAmountBadgeProps.mockClear());

  it('renders a visible pending badge with the chain icon', async () => {
    const { getByText, getByTestId } = await render(
      <ContextForScreen>
        <PendingAmountBadge amountText="+$5.00" />
      </ContextForScreen>,
    );

    expect(getByText('+$5.00')).toBeTruthy();
    expect(getByTestId('pending-receive-badge')).toBeTruthy();
    expect(amountBadgeProps()).toEqual({
      amountText: '+$5.00',
      variant: 'pending',
      iconName: 'chain',
      visible: true,
      onPress: undefined,
      accessibilityLabel: undefined,
      testID: 'pending-receive-badge',
    });
  });

  it('passes visibility, press handler and accessibility label through', async () => {
    const onPress = jest.fn();
    const { getByLabelText } = await render(
      <ContextForScreen>
        <PendingAmountBadge
          amountText="+$5.00"
          visible
          onPress={onPress}
          accessibilityLabel="Pending deposit"
        />
      </ContextForScreen>,
    );

    await fireEvent.press(getByLabelText('Pending deposit'));

    expect(onPress).toHaveBeenCalledTimes(1);
    expect(amountBadgeProps().onPress).toBe(onPress);
  });

  it('hands visible=false to the badge so it hides', async () => {
    await render(
      <ContextForScreen>
        <PendingAmountBadge amountText="+$5.00" visible={false} />
      </ContextForScreen>,
    );

    expect(amountBadgeProps().visible).toBe(false);
  });
});
