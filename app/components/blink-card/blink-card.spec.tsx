import { BlinkCard } from '@app/components/blink-card/blink-card';
import { render } from '@testing-library/react-native';
import type React from 'react';
import { Text as RNText, View } from 'react-native';

jest.mock('@react-native-community/blur', () => ({
  BlurView: 'BlurView',
}));

jest.mock('react-native-linear-gradient', () => ({
  LinearGradient: ({ children }: { children: React.ReactNode }) => <View>{children}</View>,
}));

jest.mock('@app/hooks/use-card-holder', () => ({
  useCardHolder: () => ({
    firstName: '',
    lastName: '',
    fullName: '',
    loading: false,
  }),
}));

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({
    LL: {
      CardFlow: {
        validThruLabel: () => 'VALID THRU',
        cardFrozenTitle: () => 'Card frozen',
        cardFrozenSubtitle: () => 'Card is temporarily disabled',
      },
    },
  }),
}));

jest.mock('@rn-vui/themed', () => ({
  Text: (props: React.ComponentProps<typeof RNText>) => <RNText {...props} />,
  useTheme: () => ({
    theme: {
      colors: {
        staticBrandYellow: '#F7931A',
        staticBrandSunset: '#FF9500',
        staticWhite: '#FFFFFF',
        staticBlack: '#000000',
        error: '#FF0000',
      },
    },
  }),
  makeStyles: () => () => ({
    cardWrapper: {},
    card: {},
    topRow: {},
    cardNumber: {},
    cardNumberSpacer: {},
    bottomRow: {},
    holderName: {},
    validThruContainer: {},
    validThruLabel: {},
    validThruValue: {},
    frozenOverlay: {},
    blurContainer: {},
    blurOverlay: {},
    blurTint: {},
    lockCircle: {},
    lockCircleBackground: {},
    frozenTitle: {},
    frozenSubtitle: {},
  }),
}));

jest.mock('@app/components/atomic/blink-icon/blink-icon', () => ({
  BlinkIcon: ({ name }: { name: string }) => <View testID={`icon-${name}`} />,
}));

const renderWithProviders = async (component: React.ReactElement) => {
  return render(component);
};

describe('BlinkCard', () => {
  const defaultProps = {
    cardNumber: '4242 4242 4242 4242',
    holderName: 'JOHN DOE',
    validThruDate: '2028-12-01',
    isFrozen: false,
  };

  describe('rendering basic card', () => {
    it('renders without crashing', async () => {
      const { toJSON } = await renderWithProviders(<BlinkCard {...defaultProps} />);

      expect(toJSON()).toBeTruthy();
    });

    it('displays the holder name', async () => {
      const { getByText } = await renderWithProviders(<BlinkCard {...defaultProps} />);

      expect(getByText('JOHN DOE')).toBeTruthy();
    });

    it('displays the valid thru label', async () => {
      const { getByText } = await renderWithProviders(<BlinkCard {...defaultProps} />);

      expect(getByText('VALID THRU')).toBeTruthy();
    });

    it('displays masked card number by default', async () => {
      const { getByText } = await renderWithProviders(<BlinkCard {...defaultProps} />);

      expect(getByText('•••• •••• •••• 4242')).toBeTruthy();
    });

    it('displays masked valid thru date by default', async () => {
      const { getByText } = await renderWithProviders(<BlinkCard {...defaultProps} />);

      expect(getByText('•• / ••')).toBeTruthy();
    });
  });

  describe('rendering with showCardDetails', () => {
    it('displays full card number when showCardDetails is true', async () => {
      const { getByText } = await renderWithProviders(
        <BlinkCard {...defaultProps} showCardDetails={true} />,
      );

      expect(getByText('4242 4242 4242 4242')).toBeTruthy();
    });

    it('displays valid thru date when showCardDetails is true', async () => {
      const { getByText } = await renderWithProviders(
        <BlinkCard
          {...defaultProps}
          // Date.UTC: parseCardValidThru reads UTC fields, so a local-time
          // date would render the previous month in timezones east of UTC
          validThruDate={new Date(Date.UTC(2028, 11, 1))}
          showCardDetails={true}
        />,
      );

      expect(getByText('12/ 28')).toBeTruthy();
    });
  });

  describe('rendering frozen state', () => {
    it('renders without crashing when frozen', async () => {
      const { toJSON } = await renderWithProviders(<BlinkCard {...defaultProps} isFrozen={true} />);

      expect(toJSON()).toBeTruthy();
    });

    it('displays frozen title when card is frozen', async () => {
      const { getByText } = await renderWithProviders(
        <BlinkCard {...defaultProps} isFrozen={true} />,
      );

      expect(getByText('Card frozen')).toBeTruthy();
    });

    it('displays frozen subtitle when card is frozen', async () => {
      const { getByText } = await renderWithProviders(
        <BlinkCard {...defaultProps} isFrozen={true} />,
      );

      expect(getByText('Card is temporarily disabled')).toBeTruthy();
    });

    it('does not display frozen messages when card is not frozen', async () => {
      const { queryByText } = await renderWithProviders(
        <BlinkCard {...defaultProps} isFrozen={false} />,
      );

      expect(queryByText('Card frozen')).toBeNull();
      expect(queryByText('Card is temporarily disabled')).toBeNull();
    });
  });

  describe('rendering with different card data', () => {
    it('displays different holder name', async () => {
      const { getByText } = await renderWithProviders(
        <BlinkCard {...defaultProps} holderName="SATOSHI NAKAMOTO" />,
      );

      expect(getByText('SATOSHI NAKAMOTO')).toBeTruthy();
    });

    it('displays different card number masked', async () => {
      const { getByText } = await renderWithProviders(
        <BlinkCard {...defaultProps} cardNumber="5555 5555 5555 1234" />,
      );

      expect(getByText('•••• •••• •••• 1234')).toBeTruthy();
    });

    it('handles card number with different last four digits', async () => {
      const { getByText } = await renderWithProviders(
        <BlinkCard {...defaultProps} cardNumber="1234 5678 9012 3456" />,
      );

      expect(getByText('•••• •••• •••• 3456')).toBeTruthy();
    });
  });

  describe('rendering with Date object for validThruDate', () => {
    it('handles Date object for validThruDate', async () => {
      const { getByText } = await renderWithProviders(
        <BlinkCard {...defaultProps} validThruDate={new Date('2030-06-15')} />,
      );

      expect(getByText('VALID THRU')).toBeTruthy();
    });

    it('displays correct date when showCardDetails with Date object', async () => {
      const { getByText } = await renderWithProviders(
        <BlinkCard
          {...defaultProps}
          validThruDate={new Date('2030-06-15')}
          showCardDetails={true}
        />,
      );

      expect(getByText('06/ 30')).toBeTruthy();
    });
  });

  describe('state transitions', () => {
    it('transitions from unfrozen to frozen state', async () => {
      const { queryByText, rerender } = await renderWithProviders(
        <BlinkCard {...defaultProps} isFrozen={false} />,
      );

      expect(queryByText('Card frozen')).toBeNull();

      await rerender(<BlinkCard {...defaultProps} isFrozen={true} />);

      expect(queryByText('Card frozen')).toBeTruthy();
    });

    it('transitions from frozen to unfrozen state', async () => {
      const { queryByText, rerender } = await renderWithProviders(
        <BlinkCard {...defaultProps} isFrozen={true} />,
      );

      expect(queryByText('Card frozen')).toBeTruthy();

      await rerender(<BlinkCard {...defaultProps} isFrozen={false} />);

      expect(queryByText('Card frozen')).toBeNull();
    });

    it('transitions from hidden to visible card details', async () => {
      const { queryByText, rerender } = await renderWithProviders(
        <BlinkCard {...defaultProps} showCardDetails={false} />,
      );

      expect(queryByText('•••• •••• •••• 4242')).toBeTruthy();
      expect(queryByText('4242 4242 4242 4242')).toBeNull();

      await rerender(<BlinkCard {...defaultProps} showCardDetails={true} />);

      expect(queryByText('4242 4242 4242 4242')).toBeTruthy();
    });
  });

  describe('rendering with lastFour only', () => {
    it('displays masked card number with lastFour', async () => {
      const { getByText } = await renderWithProviders(
        <BlinkCard {...defaultProps} cardNumber="1234" />,
      );

      expect(getByText('•••• •••• •••• 1234')).toBeTruthy();
    });

    it('displays masked card number with lastFour when showCardDetails is true', async () => {
      const { getByText } = await renderWithProviders(
        <BlinkCard {...defaultProps} cardNumber="1234" showCardDetails={true} />,
      );

      expect(getByText('•••• •••• •••• 1234')).toBeTruthy();
    });
  });

  describe('card number without spaces', () => {
    it('masks card number without spaces same as with spaces', async () => {
      const { getByText } = await renderWithProviders(
        <BlinkCard {...defaultProps} cardNumber="4242424242424242" />,
      );

      expect(getByText('•••• •••• •••• 4242')).toBeTruthy();
    });

    it('displays full card number without spaces when showCardDetails is true', async () => {
      const { getByText } = await renderWithProviders(
        <BlinkCard {...defaultProps} cardNumber="4242424242424242" showCardDetails={true} />,
      );

      expect(getByText('4242 4242 4242 4242')).toBeTruthy();
    });
  });

  describe('partial card numbers', () => {
    it('masks 6-digit input showing only last four', async () => {
      const { getByText } = await renderWithProviders(
        <BlinkCard {...defaultProps} cardNumber="123456" />,
      );

      expect(getByText('•••• •••• •••• 3456')).toBeTruthy();
    });

    it('pads and shows all 6 digits when showCardDetails is true', async () => {
      const { getByText } = await renderWithProviders(
        <BlinkCard {...defaultProps} cardNumber="123456" showCardDetails={true} />,
      );

      expect(getByText('•••• •••• ••12 3456')).toBeTruthy();
    });

    it('masks 8-digit input showing only last four', async () => {
      const { getByText } = await renderWithProviders(
        <BlinkCard {...defaultProps} cardNumber="12345678" />,
      );

      expect(getByText('•••• •••• •••• 5678')).toBeTruthy();
    });

    it('pads and shows all 8 digits when showCardDetails is true', async () => {
      const { getByText } = await renderWithProviders(
        <BlinkCard {...defaultProps} cardNumber="12345678" showCardDetails={true} />,
      );

      expect(getByText('•••• •••• 1234 5678')).toBeTruthy();
    });

    it('masks 12-digit input showing only last four', async () => {
      const { getByText } = await renderWithProviders(
        <BlinkCard {...defaultProps} cardNumber="123456789012" />,
      );

      expect(getByText('•••• •••• •••• 9012')).toBeTruthy();
    });

    it('pads and shows all 12 digits when showCardDetails is true', async () => {
      const { getByText } = await renderWithProviders(
        <BlinkCard {...defaultProps} cardNumber="123456789012" showCardDetails={true} />,
      );

      expect(getByText('•••• 1234 5678 9012')).toBeTruthy();
    });
  });

  describe('toUpperCase on holderName', () => {
    it('converts lowercase holder name to uppercase', async () => {
      const { getByText } = await renderWithProviders(
        <BlinkCard {...defaultProps} holderName="john doe" />,
      );

      expect(getByText('JOHN DOE')).toBeTruthy();
    });

    it('converts mixed case holder name to uppercase', async () => {
      const { getByText } = await renderWithProviders(
        <BlinkCard {...defaultProps} holderName="Satoshi Nakamoto" />,
      );

      expect(getByText('SATOSHI NAKAMOTO')).toBeTruthy();
    });

    it('keeps already uppercase holder name unchanged', async () => {
      const { getByText } = await renderWithProviders(
        <BlinkCard {...defaultProps} holderName="JOHN DOE" />,
      );

      expect(getByText('JOHN DOE')).toBeTruthy();
    });
  });

  describe('edge cases', () => {
    it('handles empty card number', async () => {
      const { getByText } = await renderWithProviders(
        <BlinkCard {...defaultProps} cardNumber="" />,
      );

      expect(getByText('•••• •••• •••• ••••')).toBeTruthy();
    });

    it('handles empty card number with showCardDetails', async () => {
      const { getByText } = await renderWithProviders(
        <BlinkCard {...defaultProps} cardNumber="" showCardDetails={true} />,
      );

      expect(getByText('•••• •••• •••• ••••')).toBeTruthy();
    });

    it('handles empty holder name', async () => {
      const { toJSON } = await renderWithProviders(<BlinkCard {...defaultProps} holderName="" />);

      expect(toJSON()).toBeTruthy();
    });

    it('handles holder name with special characters', async () => {
      const { getByText } = await renderWithProviders(
        <BlinkCard {...defaultProps} holderName="JOSÉ GARCÍA" />,
      );

      expect(getByText('JOSÉ GARCÍA')).toBeTruthy();
    });

    it('handles very long holder name', async () => {
      const { getByText } = await renderWithProviders(
        <BlinkCard {...defaultProps} holderName="ALEXANDER CHRISTOPHER BENJAMIN" />,
      );

      expect(getByText('ALEXANDER CHRISTOPHER BENJAMIN')).toBeTruthy();
    });
  });
});
