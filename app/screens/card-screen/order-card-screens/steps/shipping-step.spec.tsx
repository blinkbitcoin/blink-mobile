import { ShippingStep } from '@app/screens/card-screen/order-card-screens/steps/shipping-step';
import type { ShippingAddress } from '@app/screens/card-screen/types';
import { fireEvent, render, screen, within } from '@testing-library/react-native';
import React from 'react';
import { Text as RNText, View } from 'react-native';

jest.mock('@rn-vui/themed', () => {
  const colors = {
    textOnBackground: '#000000',
    textSecondary: '#393939',
    accent: '#3B82F6',
    textMuted: '#666666',
    neutral: '#E0E0E0',
    transparent: 'transparent',
    success: '#00C853',
  };
  return {
    Text: (props: React.ComponentProps<typeof RNText>) => <RNText {...props} />,
    useTheme: () => ({ theme: { colors } }),
    makeStyles: (factory: (theme: { colors: typeof colors }) => Record<string, object>) => () =>
      factory({ colors }),
  };
});

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({
    LL: {
      CardFlow: {
        OrderPhysicalCard: {
          Shipping: {
            registeredAddress: () => 'Registered address',
            useRegisteredAddress: () => 'Use registered address as shipping address',
            delivery: () => 'Delivery',
            standardDelivery: () => 'Standard delivery',
            expressDelivery: () => 'Express delivery',
            businessDays: ({ day1, day2 }: { day1: string; day2: string }) =>
              `${day1}-${day2} business days`,
            free: () => 'FREE',
            deliveryInformation: () => 'Delivery information',
            bullet1: () => 'Delivery bullet 1',
            bullet2: () => 'Delivery bullet 2',
            bullet3: () => 'Delivery bullet 3',
            bullet4: () => 'Delivery bullet 4',
            cardFeatures: () => 'Card features',
            feature1: () => 'Feature 1',
            feature2: () => 'Feature 2',
            feature3: () => 'Feature 3',
            feature4: () => 'Feature 4',
          },
        },
        ShippingAddress: {
          important: () => 'Important',
          importantDescription: () => 'Important description',
          noPOBoxes: () => 'No PO Boxes',
          signatureRequired: () => 'Signature required',
          supportedRegions: () => 'US only',
        },
      },
    },
  }),
}));

let mockStandardPriceUsd = 0;
jest.mock('@app/config/feature-flags-context', () => ({
  useRemoteConfig: () => ({
    replaceCardDeliveryConfig: {
      standard: { minDays: 7, maxDays: 10, priceUsd: mockStandardPriceUsd },
      express: { minDays: 1, maxDays: 2, priceUsd: 15 },
    },
  }),
}));

jest.mock('@app/hooks/use-display-currency', () => ({
  useDisplayCurrency: () => ({
    formatCurrency: ({ amountInMajorUnits }: { amountInMajorUnits: number; currency: string }) =>
      `$${amountInMajorUnits.toFixed(2)}`,
  }),
}));

jest.mock('@app/graphql/generated', () => ({
  WalletCurrency: { Usd: 'USD' },
}));

jest.mock('@app/screens/card-screen/utils', () => ({
  addressToLines: jest.requireActual<
    typeof import('../../../../../__tests__/screens/card-screen/helpers/mock-address-utils')
  >('../../../../../__tests__/screens/card-screen/helpers/mock-address-utils').mockAddressToLines,
}));

jest.mock('@app/components/checkbox-row', () => {
  const { View, Text: RNText } = jest.requireActual('react-native');
  return {
    CheckboxRow: ({
      label,
      isChecked,
      onPress,
    }: {
      label: string;
      isChecked: boolean;
      onPress: () => void;
    }) => (
      <View
        testID="checkbox-row"
        accessibilityRole="checkbox"
        accessibilityState={{ checked: isChecked }}
        onTouchEnd={onPress}
      >
        <RNText>{label}</RNText>
      </View>
    ),
  };
});

jest.mock('@app/components/card-screen', () => ({
  OptionRow: ({ title, subtitle, value }: { title: string; subtitle: string; value: string }) => (
    <View testID="option-row">
      <RNText>{title}</RNText>
      <RNText>{subtitle}</RNText>
      <RNText testID="option-value">{value}</RNText>
    </View>
  ),
  MultiLineField: ({ lines }: { lines: string[] }) => (
    <View testID="multi-line-field">
      {lines.map((line: string) => (
        <RNText key={line}>{line}</RNText>
      ))}
    </View>
  ),
  ShippingAddressForm: ({
    address,
    onValidityChange,
  }: {
    address: ShippingAddress;
    onValidityChange?: (isValid: boolean) => void;
  }) => {
    React.useEffect(() => {
      onValidityChange?.(true);
    }, [onValidityChange]);
    return (
      <View testID="shipping-address-form">
        <RNText>{address.line1}</RNText>
      </View>
    );
  },
  InfoCard: ({ title, bulletItems }: { title: string; bulletItems: string[] }) => (
    <View testID="info-card">
      <RNText>{title}</RNText>
      {bulletItems?.map((item: string) => (
        <RNText key={item}>{item}</RNText>
      ))}
    </View>
  ),
}));

describe('ShippingStep', () => {
  const mockCustomAddress: ShippingAddress = {
    firstName: 'Satoshi',
    lastName: 'Nakamoto',
    line1: '123 Main Street',
    line2: 'Apt 4B',
    city: 'New York',
    region: 'NY',
    postalCode: '10001',
    countryCode: 'US',
  };

  const defaultProps = {
    hasRegisteredAddress: true,
    registeredAddress: mockCustomAddress,
    useRegisteredAddress: true,
    onToggleUseRegisteredAddress: jest.fn(),
    customAddress: mockCustomAddress,
    onCustomAddressChange: jest.fn(),
  };

  beforeEach(() => {
    jest.clearAllMocks();
    mockStandardPriceUsd = 0;
  });

  describe('rendering', () => {
    it('renders without crashing', async () => {
      const { toJSON } = await render(<ShippingStep {...defaultProps} />);

      expect(toJSON()).toBeTruthy();
    });

    it('displays registered address section title', async () => {
      const { getByText } = await render(<ShippingStep {...defaultProps} />);

      expect(getByText('Registered address')).toBeTruthy();
    });

    it('displays registered address', async () => {
      const { getByText } = await render(<ShippingStep {...defaultProps} />);

      expect(getByText('123 Main Street')).toBeTruthy();
      expect(getByText('New York, NY, 10001')).toBeTruthy();
      expect(getByText('United States')).toBeTruthy();
    });

    it('displays checkbox', async () => {
      const { getByText } = await render(<ShippingStep {...defaultProps} />);

      expect(getByText('Use registered address as shipping address')).toBeTruthy();
    });

    it('displays standard delivery OptionRow with business days and FREE', async () => {
      const { getByText, getByTestId } = await render(<ShippingStep {...defaultProps} />);

      expect(getByText('Standard delivery')).toBeTruthy();
      expect(getByText('7-10 business days')).toBeTruthy();
      expect(getByTestId('option-value').props.children).toBe('FREE');
    });

    it('displays delivery information card', async () => {
      const { getByText } = await render(<ShippingStep {...defaultProps} />);

      expect(getByText('Delivery information')).toBeTruthy();
      expect(getByText('Delivery bullet 1')).toBeTruthy();
      expect(getByText('Delivery bullet 2')).toBeTruthy();
      expect(getByText('Delivery bullet 3')).toBeTruthy();
      expect(getByText('Delivery bullet 4')).toBeTruthy();
    });

    it('displays card features card', async () => {
      const { getByText } = await render(<ShippingStep {...defaultProps} />);

      expect(getByText('Card features')).toBeTruthy();
      expect(getByText('Feature 1')).toBeTruthy();
      expect(getByText('Feature 2')).toBeTruthy();
      expect(getByText('Feature 3')).toBeTruthy();
      expect(getByText('Feature 4')).toBeTruthy();
    });
  });

  describe('checkbox toggle', () => {
    it('hides form when checked', async () => {
      const { queryByTestId } = await render(
        <ShippingStep {...defaultProps} useRegisteredAddress={true} />,
      );

      expect(queryByTestId('shipping-address-form')).toBeNull();
    });

    it('shows form when unchecked', async () => {
      const { getByTestId } = await render(
        <ShippingStep {...defaultProps} useRegisteredAddress={false} />,
      );

      expect(getByTestId('shipping-address-form')).toBeTruthy();
    });

    it('calls onToggleUseRegisteredAddress when pressed', async () => {
      const { getByTestId } = await render(<ShippingStep {...defaultProps} />);

      await fireEvent(getByTestId('checkbox-row'), 'touchEnd');

      expect(defaultProps.onToggleUseRegisteredAddress).toHaveBeenCalledTimes(1);
    });
  });

  describe('address display', () => {
    it('shows registered address when checked', async () => {
      const { getByText } = await render(
        <ShippingStep {...defaultProps} useRegisteredAddress={true} />,
      );

      expect(getByText('123 Main Street')).toBeTruthy();
      expect(getByText('Apt 4B')).toBeTruthy();
      expect(getByText('New York, NY, 10001')).toBeTruthy();
      expect(getByText('United States')).toBeTruthy();
    });

    it('shows address form with custom address when unchecked', async () => {
      const customAddr: ShippingAddress = {
        firstName: 'Joe',
        lastName: 'Nakamoto',
        line1: '456 Oak Avenue',
        line2: '',
        city: 'Austin',
        region: 'TX',
        postalCode: '73301',
        countryCode: 'US',
      };

      const { getByTestId } = await render(
        <ShippingStep {...defaultProps} useRegisteredAddress={false} customAddress={customAddr} />,
      );

      expect(getByTestId('shipping-address-form')).toBeTruthy();
    });
  });

  describe('shipping form', () => {
    it('shows ShippingAddressForm when unchecked', async () => {
      const { getByTestId } = await render(
        <ShippingStep {...defaultProps} useRegisteredAddress={false} />,
      );

      expect(getByTestId('shipping-address-form')).toBeTruthy();
    });

    it('shows Important InfoCard when unchecked', async () => {
      const { getByText } = await render(
        <ShippingStep {...defaultProps} useRegisteredAddress={false} />,
      );

      expect(getByText('Important')).toBeTruthy();
      expect(getByText('No PO Boxes')).toBeTruthy();
      expect(getByText('Signature required')).toBeTruthy();
      expect(getByText('US only')).toBeTruthy();
    });
  });

  describe('no registered address', () => {
    const noAddressProps = {
      ...defaultProps,
      hasRegisteredAddress: false,
      useRegisteredAddress: false,
    };

    it('hides registered address section', async () => {
      const { queryByText } = await render(<ShippingStep {...noAddressProps} />);

      expect(queryByText('Registered address')).toBeNull();
    });

    it('hides checkbox', async () => {
      const { queryByTestId } = await render(<ShippingStep {...noAddressProps} />);

      expect(queryByTestId('checkbox-row')).toBeNull();
    });

    it('shows shipping form', async () => {
      const { getByTestId } = await render(<ShippingStep {...noAddressProps} />);

      expect(getByTestId('shipping-address-form')).toBeTruthy();
    });
  });

  describe('standard delivery price', () => {
    it('shows the formatted USD price when standard delivery is not free', async () => {
      mockStandardPriceUsd = 4.5;

      const { getByTestId, queryByText } = await render(<ShippingStep {...defaultProps} />);

      expect(getByTestId('option-value').props.children).toBe('$4.50');
      expect(queryByText('FREE')).toBeNull();
    });
  });

  describe('registered address chosen but not available', () => {
    it('shows neither the registered address, the checkbox nor the form', async () => {
      const { queryByText, queryByTestId, getByText } = await render(
        <ShippingStep {...defaultProps} hasRegisteredAddress={false} useRegisteredAddress={true} />,
      );

      expect(queryByText('Registered address')).toBeNull();
      expect(queryByTestId('checkbox-row')).toBeNull();
      expect(queryByTestId('shipping-address-form')).toBeNull();
      expect(getByText('Standard delivery')).toBeTruthy();
    });
  });

  describe('form validity', () => {
    it('passes the validity callback through to the address form', async () => {
      const onFormValidityChange = jest.fn();

      await render(
        <ShippingStep
          {...defaultProps}
          useRegisteredAddress={false}
          onFormValidityChange={onFormValidityChange}
        />,
      );

      expect(onFormValidityChange).toHaveBeenCalledWith(true);
    });
  });

  describe('layout styles', () => {
    it('styles the section titles in the theme secondary text', async () => {
      const { getByText } = await render(<ShippingStep {...defaultProps} />);

      expect(getByText('Delivery').props.style).toEqual(
        expect.objectContaining({ color: '#393939', fontSize: 14 }),
      );
    });

    it('rounds the delivery card and spaces the checkbox group', async () => {
      await render(<ShippingStep {...defaultProps} />);

      const viewWithStyle = (style: object) => {
        const matches = screen.container.queryAll(
          (node) =>
            node.type === 'View' && JSON.stringify(node.props.style) === JSON.stringify(style),
        );
        expect(matches).toHaveLength(1);
        return matches[0];
      };

      const deliveryCard = viewWithStyle({ borderRadius: 12, overflow: 'hidden' });
      expect(within(deliveryCard).getByTestId('option-row')).toBeTruthy();

      const checkboxGroup = viewWithStyle({ gap: 17 });
      expect(within(checkboxGroup).getByTestId('checkbox-row')).toBeTruthy();
    });
  });
});
