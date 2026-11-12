import { DeliveryStep } from '@app/screens/card-screen/replace-card-screens/steps/delivery-step';
import type { ShippingAddress } from '@app/screens/card-screen/types';
import { fireEvent, render } from '@testing-library/react-native';
import type React from 'react';
import { Text as RNText, View } from 'react-native';

jest.mock('@rn-vui/themed', () => ({
  Text: (props: React.ComponentProps<typeof RNText>) => <RNText {...props} />,
  useTheme: () => ({
    theme: {
      colors: {
        textOnBackground: '#000000',
        accent: '#3B82F6',
        textMuted: '#666666',
        neutral: '#E0E0E0',
        transparent: 'transparent',
        staticSuccess: '#00C853',
      },
    },
  }),
  makeStyles: () => () => ({
    section: {},
    sectionTitle: {},
    settingsGroupContainer: {},
    dividerStyle: {},
    checkboxFormGroup: {},
  }),
}));

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({
    LL: {
      CardFlow: {
        ReplaceCard: {
          Delivery: {
            standardDelivery: () => 'Standard delivery',
            expressDelivery: () => 'Express delivery',
            businessDays: ({ day1, day2 }: { day1: string; day2: string }) =>
              `${day1}-${day2} business days`,
            free: () => 'FREE',
            shippingAddress: () => 'Shipping address',
            useRegisteredAddress: () => 'Use registered address as shipping address',
          },
        },
      },
    },
  }),
}));

jest.mock('@app/config/feature-flags-context', () => ({
  useRemoteConfig: () => ({
    replaceCardDeliveryConfig: {
      standard: { minDays: 7, maxDays: 10, priceUsd: 0 },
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
  SelectableOptionRow: ({
    title,
    subtitle,
    value,
    isSelected,
    onPress,
  }: {
    title: string;
    subtitle: string;
    value: string;
    isSelected: boolean;
    onPress: () => void;
  }) => (
    <View
      testID={`option-${title}`}
      accessibilityRole="radio"
      accessibilityState={{ selected: isSelected }}
      onTouchEnd={onPress}
    >
      <RNText>{title}</RNText>
      <RNText>{subtitle}</RNText>
      <RNText testID={`value-${title}`}>{value}</RNText>
    </View>
  ),
  MultiLineField: ({ lines }: { lines: string[] }) => (
    <View testID="multi-line-field">
      {lines.map((line: string) => (
        <RNText key={line}>{line}</RNText>
      ))}
    </View>
  ),
  ShippingAddressForm: ({ address }: { address: ShippingAddress }) => (
    <View testID="shipping-address-form">
      <RNText>{address.line1}</RNText>
    </View>
  ),
}));

jest.mock('@app/screens/settings-screen/group', () => ({
  SettingsGroup: ({ items }: { items: (() => React.ReactNode)[] }) => (
    <View testID="settings-group">
      {items.map((Item: () => React.ReactNode, idx: number) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: mirrors the real SettingsGroup, whose items have no stable identity
        <View key={idx}>{Item()}</View>
      ))}
    </View>
  ),
}));

describe('DeliveryStep', () => {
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
    selectedDelivery: null,
    onSelectDelivery: jest.fn(),
    hasRegisteredAddress: true,
    registeredAddress: mockCustomAddress,
    useRegisteredAddress: true,
    onToggleUseRegisteredAddress: jest.fn(),
    customAddress: mockCustomAddress,
    onCustomAddressChange: jest.fn(),
  };

  beforeEach(jest.clearAllMocks);

  describe('rendering', () => {
    it('renders without crashing', async () => {
      const { toJSON } = await render(<DeliveryStep {...defaultProps} />);

      expect(toJSON()).toBeTruthy();
    });

    it('displays delivery options', async () => {
      const { getByText } = await render(<DeliveryStep {...defaultProps} />);

      expect(getByText('Standard delivery')).toBeTruthy();
      expect(getByText('Express delivery')).toBeTruthy();
    });

    it('displays shipping address section', async () => {
      const { getByText } = await render(<DeliveryStep {...defaultProps} />);

      expect(getByText('Shipping address')).toBeTruthy();
    });

    it('displays use registered address checkbox', async () => {
      const { getByText } = await render(<DeliveryStep {...defaultProps} />);

      expect(getByText('Use registered address as shipping address')).toBeTruthy();
    });
  });

  describe('delivery options', () => {
    it('displays standard delivery with business days', async () => {
      const { getByText } = await render(<DeliveryStep {...defaultProps} />);

      expect(getByText('7-10 business days')).toBeTruthy();
    });

    it('displays standard delivery as free', async () => {
      const { getByTestId } = await render(<DeliveryStep {...defaultProps} />);

      expect(getByTestId('value-Standard delivery')).toBeTruthy();
      expect(getByTestId('value-Standard delivery').props.children).toBe('FREE');
    });

    it('displays express delivery with business days', async () => {
      const { getByText } = await render(<DeliveryStep {...defaultProps} />);

      expect(getByText('1-2 business days')).toBeTruthy();
    });

    it('displays express delivery price', async () => {
      const { getByTestId } = await render(<DeliveryStep {...defaultProps} />);

      expect(getByTestId('value-Express delivery').props.children).toBe('$15.00');
    });
  });

  describe('checkbox toggle', () => {
    it('hides shipping address form when using registered address', async () => {
      const { queryByTestId } = await render(
        <DeliveryStep {...defaultProps} useRegisteredAddress={true} />,
      );

      expect(queryByTestId('shipping-address-form')).toBeNull();
    });

    it('shows shipping address form when not using registered address', async () => {
      const { getByTestId } = await render(
        <DeliveryStep {...defaultProps} useRegisteredAddress={false} />,
      );

      expect(getByTestId('shipping-address-form')).toBeTruthy();
    });

    it('calls onToggleUseRegisteredAddress when checkbox pressed', async () => {
      const { getByTestId } = await render(<DeliveryStep {...defaultProps} />);

      await fireEvent(getByTestId('checkbox-row'), 'touchEnd');

      expect(defaultProps.onToggleUseRegisteredAddress).toHaveBeenCalledTimes(1);
    });
  });

  describe('address display', () => {
    it('displays registered address when checkbox checked', async () => {
      const { getByText } = await render(
        <DeliveryStep {...defaultProps} useRegisteredAddress={true} />,
      );

      expect(getByText('123 Main Street')).toBeTruthy();
      expect(getByText('New York, NY, 10001')).toBeTruthy();
      expect(getByText('United States')).toBeTruthy();
    });

    it('hides address preview and shows form when checkbox unchecked', async () => {
      const { queryByTestId, getByTestId } = await render(
        <DeliveryStep {...defaultProps} useRegisteredAddress={false} />,
      );

      expect(queryByTestId('multi-line-field')).toBeNull();
      expect(getByTestId('shipping-address-form')).toBeTruthy();
    });
  });

  describe('interactions', () => {
    it('calls onSelectDelivery with standard when pressed', async () => {
      const { getByTestId } = await render(<DeliveryStep {...defaultProps} />);

      await fireEvent(getByTestId('option-Standard delivery'), 'touchEnd');

      expect(defaultProps.onSelectDelivery).toHaveBeenCalledWith('standard');
    });

    it('calls onSelectDelivery with express when pressed', async () => {
      const { getByTestId } = await render(<DeliveryStep {...defaultProps} />);

      await fireEvent(getByTestId('option-Express delivery'), 'touchEnd');

      expect(defaultProps.onSelectDelivery).toHaveBeenCalledWith('express');
    });
  });

  describe('selection state', () => {
    it('highlights standard delivery when selected', async () => {
      const { getByTestId } = await render(
        <DeliveryStep {...defaultProps} selectedDelivery="standard" />,
      );

      const option = getByTestId('option-Standard delivery');
      expect(option.props.accessibilityState).toEqual({ selected: true });
    });

    it('highlights express delivery when selected', async () => {
      const { getByTestId } = await render(
        <DeliveryStep {...defaultProps} selectedDelivery="express" />,
      );

      const option = getByTestId('option-Express delivery');
      expect(option.props.accessibilityState).toEqual({ selected: true });
    });
  });

  describe('no registered address', () => {
    it('hides checkbox when hasRegisteredAddress is false', async () => {
      const { queryByTestId } = await render(
        <DeliveryStep
          {...defaultProps}
          hasRegisteredAddress={false}
          useRegisteredAddress={false}
        />,
      );

      expect(queryByTestId('checkbox-row')).toBeNull();
    });

    it('shows form when hasRegisteredAddress is false', async () => {
      const { getByTestId } = await render(
        <DeliveryStep
          {...defaultProps}
          hasRegisteredAddress={false}
          useRegisteredAddress={false}
        />,
      );

      expect(getByTestId('shipping-address-form')).toBeTruthy();
    });

    it('shows checkbox when hasRegisteredAddress is true', async () => {
      const { getByTestId } = await render(
        <DeliveryStep {...defaultProps} hasRegisteredAddress={true} />,
      );

      expect(getByTestId('checkbox-row')).toBeTruthy();
    });
  });
});
