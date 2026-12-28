import { ConfirmStep } from '@app/screens/card-screen/replace-card-screens/steps/confirm-step';
import type { ShippingAddress } from '@app/screens/card-screen/types';
import { fireEvent, render } from '@testing-library/react-native';
import type React from 'react';
import { Pressable, Text as RNText, View } from 'react-native';

jest.mock('@rn-vui/themed', () => ({
  Text: ({ children }: { children: React.ReactNode }) => <RNText>{children}</RNText>,
  makeStyles: () => () => ({}),
  useTheme: () => ({
    theme: {
      colors: {
        success: '#00C853',
      },
    },
  }),
}));

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({
    LL: {
      CardFlow: {
        ReplaceCard: {
          ReportIssue: {
            lostCard: () => 'Lost card',
            stolenCard: () => 'Stolen card',
            damagedCard: () => 'Damaged card',
          },
          Confirm: {
            requestSummary: () => 'Request summary',
            issueType: () => 'Issue type',
            delivery: () => 'Delivery',
            deliveryTime: () => 'Delivery time',
            shippingCost: () => 'Shipping cost',
            importantInformation: () => 'Important information',
            samePin: () => 'Your new card will have the same PIN number',
            shippingAddress: () => 'Shipping address',
            replacementFee: () => 'Replacement fee',
            shippingIncluded: () => 'Included in the fee',
            paidFromCardBalance: ({ fee }: { fee: string }) =>
              `The ${fee} fee is paid from your Card Balance`,
            shortOfBalanceTitle: () => 'Not enough in your Card Balance',
            shortOfBalanceDescription: ({ fee }: { fee: string }) =>
              `Add funds to cover the ${fee} fee, then pay again.`,
          },
        },
        CardDashboard: {
          addFunds: () => 'Add funds',
        },
      },
    },
  }),
}));

let mockCourier = {
  title: 'Courier delivery',
  businessDays: '3-7 business days',
  firstCardPrice: 'FREE',
  replacementPrice: 'FREE',
  isReplacementFree: true,
};

jest.mock('@app/screens/card-screen/hooks', () => ({
  useCourierDelivery: () => mockCourier,
}));

jest.mock('@app/components/card-screen', () => ({
  InfoSection: ({
    title,
    items,
  }: {
    title: string;
    items: { label: string; value: string; valueColor?: string }[];
  }) => (
    <View testID="info-section">
      <RNText>{title}</RNText>
      {items.map((item: { label: string; value: string; valueColor?: string }) => (
        <View key={item.label} testID={`info-item-${item.label}`}>
          <RNText>{item.label}</RNText>
          <RNText testID={`info-value-${item.label}`} accessibilityHint={item.valueColor}>
            {item.value}
          </RNText>
        </View>
      ))}
    </View>
  ),
  MultiLineField: ({ lines }: { lines: string[] }) => (
    <View testID="shipping-address">
      {lines.map((line: string) => (
        <RNText key={line}>{line}</RNText>
      ))}
    </View>
  ),
  InfoCard: ({
    title,
    description,
    bulletItems,
  }: {
    title: string;
    description?: string;
    bulletItems?: string[];
  }) => (
    <View testID={description ? 'notice-card' : 'info-card'}>
      <RNText>{title}</RNText>
      {description && <RNText>{description}</RNText>}
      {bulletItems?.map((item: string) => (
        <RNText key={item}>{item}</RNText>
      ))}
    </View>
  ),
}));

jest.mock('@app/components/atomic/blink-secondary-button', () => ({
  BlinkSecondaryButton: ({
    title,
    onPress,
    disabled,
  }: {
    title: string;
    onPress: () => void;
    disabled?: boolean;
  }) => (
    <Pressable onPress={onPress} disabled={disabled}>
      <RNText>{title}</RNText>
    </Pressable>
  ),
}));

const mockAddFunds = jest.fn();

const PAYMENT = {
  replacementFee: '$100.00',
  isShortOfBalance: false,
  onAddFunds: mockAddFunds,
  isAddFundsDisabled: false,
};

const address: ShippingAddress = {
  firstName: 'José',
  lastName: 'Núñez',
  line1: '12 Rue Hélène',
  line2: '',
  city: 'Montréal',
  region: 'QC',
  postalCode: 'H2X 1Y4',
  countryCode: 'CA',
};

describe('ConfirmStep', () => {
  beforeEach(jest.clearAllMocks);

  describe('physical card', () => {
    it('renders without crashing', async () => {
      const { toJSON } = await render(
        <ConfirmStep
          issueType="lost"
          isVirtualCard={false}
          shippingAddress={address}
          {...PAYMENT}
        />,
      );

      expect(toJSON()).toBeTruthy();
    });

    it('displays request summary title', async () => {
      const { getByText } = await render(
        <ConfirmStep
          issueType="lost"
          isVirtualCard={false}
          shippingAddress={address}
          {...PAYMENT}
        />,
      );

      expect(getByText('Request summary')).toBeTruthy();
    });

    it('displays all summary labels including delivery', async () => {
      const { getByText, getByTestId } = await render(
        <ConfirmStep
          issueType="lost"
          isVirtualCard={false}
          shippingAddress={address}
          {...PAYMENT}
        />,
      );

      expect(getByText('Issue type')).toBeTruthy();
      expect(getByText('Delivery')).toBeTruthy();
      expect(getByText('Delivery time')).toBeTruthy();
      expect(getByTestId('info-item-Courier delivery')).toBeTruthy();
    });

    /** The courier row is labelled with the courier itself (D126); shipping comes with
     *  the replacement fee, which is its own row. */
    it('shows the courier, its business days and that it comes with the fee', async () => {
      const { getByTestId } = await render(
        <ConfirmStep
          issueType="lost"
          isVirtualCard={false}
          shippingAddress={address}
          {...PAYMENT}
        />,
      );

      expect(getByTestId('info-value-Issue type').props.children).toBe('Lost card');
      expect(getByTestId('info-value-Delivery').props.children).toBe('Courier delivery');
      expect(getByTestId('info-value-Delivery time').props.children).toBe('3-7 business days');
      expect(getByTestId('info-value-Courier delivery').props.children).toBe('Included in the fee');
      expect(getByTestId('info-value-Courier delivery').props.accessibilityHint).toBe('#00C853');
    });

    /** blink-card's fee covers the shipping, so a courier price the config gives is
     *  never shown next to it as a second charge. */
    it('shows no courier price of its own, whatever the config says', async () => {
      mockCourier = {
        ...mockCourier,
        replacementPrice: '$100.00',
        isReplacementFree: false,
      };
      const { getByTestId } = await render(
        <ConfirmStep
          issueType="stolen"
          isVirtualCard={false}
          shippingAddress={address}
          {...PAYMENT}
        />,
      );

      expect(getByTestId('info-value-Issue type').props.children).toBe('Stolen card');
      expect(getByTestId('info-value-Courier delivery').props.children).toBe('Included in the fee');
      mockCourier = { ...mockCourier, replacementPrice: 'FREE', isReplacementFree: true };
    });
  });

  /** blink-card ships to what the member reviews here, in the letters Rain takes. */
  describe('shipping address', () => {
    it('shows where the new card goes, romanized as it is sent', async () => {
      const { getByText, getByTestId } = await render(
        <ConfirmStep
          issueType="lost"
          isVirtualCard={false}
          shippingAddress={address}
          {...PAYMENT}
        />,
      );

      expect(getByText('Shipping address')).toBeTruthy();
      expect(getByText('12 Rue Helene')).toBeTruthy();
      expect(getByText('Montreal, QC, H2X 1Y4')).toBeTruthy();
      expect(getByTestId('shipping-address').children).toHaveLength(3);
    });

    it('leaves the name out, which the replacement does not ask for', async () => {
      const { queryByText } = await render(
        <ConfirmStep
          issueType="lost"
          isVirtualCard={false}
          shippingAddress={address}
          {...PAYMENT}
        />,
      );

      expect(queryByText(/Jose/)).toBeNull();
    });

    it('has no address for a virtual card, which ships nothing', async () => {
      const { queryByText, queryByTestId } = await render(
        <ConfirmStep
          issueType="lost"
          isVirtualCard={true}
          shippingAddress={address}
          {...PAYMENT}
        />,
      );

      expect(queryByText('Shipping address')).toBeNull();
      expect(queryByTestId('shipping-address')).toBeNull();
    });
  });

  describe('virtual card', () => {
    it('displays only issue type without delivery info', async () => {
      const { getByTestId, queryByTestId } = await render(
        <ConfirmStep
          issueType="lost"
          isVirtualCard={true}
          shippingAddress={address}
          {...PAYMENT}
        />,
      );

      expect(getByTestId('info-value-Issue type').props.children).toBe('Lost card');
      expect(queryByTestId('info-item-Delivery')).toBeNull();
      expect(queryByTestId('info-item-Delivery time')).toBeNull();
      expect(queryByTestId('info-item-Courier delivery')).toBeNull();
    });
  });

  /** The confirmation says the fee is paid from the Card Balance (D124), and that the PIN
   *  stays (D122, D126). Whether the numbers change and what happens to the current card
   *  wait for the issuer's answer (P5). */
  describe('important information', () => {
    const reasons = ['lost', 'stolen', 'damaged'] as const;

    reasons.forEach((issueType) => {
      it(`says where the fee comes from and that the PIN stays for a ${issueType} card`, async () => {
        const { getByText, getByTestId } = await render(
          <ConfirmStep
            issueType={issueType}
            isVirtualCard={false}
            shippingAddress={address}
            {...PAYMENT}
          />,
        );

        expect(getByText('Important information')).toBeTruthy();
        expect(getByText('The $100.00 fee is paid from your Card Balance')).toBeTruthy();
        expect(getByText('Your new card will have the same PIN number')).toBeTruthy();
        expect(getByTestId('info-card').children).toHaveLength(3);
      });
    });

    it('says only that the PIN stays for a virtual card, which pays nothing here', async () => {
      const { getByText, queryByText } = await render(
        <ConfirmStep
          issueType="lost"
          isVirtualCard={true}
          shippingAddress={address}
          {...PAYMENT}
        />,
      );

      expect(getByText('Your new card will have the same PIN number')).toBeTruthy();
      expect(queryByText(/fee is paid/)).toBeNull();
    });
  });

  describe('the fee', () => {
    it('shows what the replacement costs for a physical card', async () => {
      const { getByTestId } = await render(
        <ConfirmStep
          issueType="damaged"
          isVirtualCard={false}
          shippingAddress={address}
          {...PAYMENT}
        />,
      );

      expect(getByTestId('info-value-Replacement fee').props.children).toBe('$100.00');
    });

    it('has no fee row for a virtual card', async () => {
      const { queryByTestId } = await render(
        <ConfirmStep
          issueType="lost"
          isVirtualCard={true}
          shippingAddress={address}
          {...PAYMENT}
        />,
      );

      expect(queryByTestId('info-item-Replacement fee')).toBeNull();
    });
  });

  describe('a Card Balance short of the fee', () => {
    it('says so and offers to add funds', async () => {
      const { getByText, getByTestId } = await render(
        <ConfirmStep
          issueType="lost"
          isVirtualCard={false}
          shippingAddress={address}
          {...PAYMENT}
          isShortOfBalance={true}
        />,
      );

      expect(getByTestId('notice-card')).toBeTruthy();
      expect(getByText('Not enough in your Card Balance')).toBeTruthy();
      expect(getByText('Add funds to cover the $100.00 fee, then pay again.')).toBeTruthy();

      await fireEvent.press(getByText('Add funds'));
      expect(mockAddFunds).toHaveBeenCalledTimes(1);
    });

    it('holds Add funds while a payment is on its way', async () => {
      const { getByText } = await render(
        <ConfirmStep
          issueType="lost"
          isVirtualCard={false}
          shippingAddress={address}
          {...PAYMENT}
          isShortOfBalance={true}
          isAddFundsDisabled={true}
        />,
      );

      await fireEvent.press(getByText('Add funds'));
      expect(mockAddFunds).not.toHaveBeenCalled();
    });

    it("shows nothing while the balance isn't known to be short", async () => {
      const { queryByTestId, queryByText } = await render(
        <ConfirmStep
          issueType="lost"
          isVirtualCard={false}
          shippingAddress={address}
          {...PAYMENT}
        />,
      );

      expect(queryByTestId('notice-card')).toBeNull();
      expect(queryByText('Add funds')).toBeNull();
    });

    it('shows nothing for a virtual card, which pays nothing here', async () => {
      const { queryByTestId } = await render(
        <ConfirmStep
          issueType="lost"
          isVirtualCard={true}
          shippingAddress={address}
          {...PAYMENT}
          isShortOfBalance={true}
        />,
      );

      expect(queryByTestId('notice-card')).toBeNull();
    });
  });
});
