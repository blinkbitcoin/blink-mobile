import { loadLocale } from '@app/i18n/i18n-util.sync';
import { OrderCardScreen } from '@app/screens/card-screen/order-card-screens/order-card-screen';
import { toastShow } from '@app/utils/toast';
import { act, fireEvent, render } from '@testing-library/react-native';
import React from 'react';
import { flushEffects } from '../../../../__tests__/helpers/flush-effects';
import { ContextForScreen } from '../../../../__tests__/screens/helper';

jest.mock('react-native-reanimated', () => {
  const RNView = jest.requireActual<typeof import('react-native')>('react-native').View;
  return {
    __esModule: true,
    default: {
      View: RNView,
      createAnimatedComponent: (component: React.ComponentType) => component,
    },
    useSharedValue: (initial: number) => ({ value: initial }),
    useAnimatedStyle: () => ({}),
    withTiming: (value: number) => value,
    interpolateColor: () => 'transparent',
  };
});

jest.mock('@app/config/feature-flags-context', () => ({
  useRemoteConfig: () => ({
    replaceCardDeliveryConfig: {
      courier: { minDays: 3, maxDays: 7, priceUsd: 0 },
    },
  }),
}));

jest.mock('@app/hooks/use-display-currency', () => ({
  useDisplayCurrency: () => ({
    formatCurrency: ({ amountInMajorUnits }: { amountInMajorUnits: number; currency: string }) =>
      `$${amountInMajorUnits.toFixed(2)}`,
  }),
}));

jest.mock(
  '@app/utils/address-metadata',
  () =>
    jest.requireActual<
      typeof import('../../../../__tests__/screens/card-screen/helpers/mock-address-metadata')
    >('../../../../__tests__/screens/card-screen/helpers/mock-address-metadata')
      .mockAddressMetadata,
);

jest.mock('@app/screens/card-screen/utils', () => ({
  ...jest.requireActual('@app/screens/card-screen/utils/address'),
  ...jest.requireActual('@app/screens/card-screen/utils/address-labels'),
  addressToLines: jest.requireActual<
    typeof import('../../../../__tests__/screens/card-screen/helpers/mock-address-utils')
  >('../../../../__tests__/screens/card-screen/helpers/mock-address-utils').mockAddressToLines,
}));

jest.mock('@app/utils/toast', () => ({
  toastShow: jest.fn(),
}));

const mockTypedAddress = {
  firstName: 'Satoshi',
  lastName: 'Nakamoto',
  line1: '456 Office Park',
  line2: 'Suite 9',
  city: 'Austin',
  region: 'TX',
  postalCode: '73301',
  countryCode: 'US',
};

let mockIsFormValid = true;

/** The form itself is covered by its own spec: here it reports its validity and lets a
 *  test type the whole address in one press. */
jest.mock('@app/components/card-screen/shipping-address-form', () => {
  const { Text, View: RNView } = jest.requireActual('react-native');
  return {
    ShippingAddressForm: ({
      address,
      onAddressChange,
      onValidityChange,
    }: {
      address: { line1: string };
      onAddressChange: (address: typeof mockTypedAddress) => void;
      onValidityChange?: (isValid: boolean) => void;
    }) => {
      React.useEffect(() => {
        onValidityChange?.(mockIsFormValid);
      }, [onValidityChange]);
      return (
        <RNView testID="shipping-address-form">
          <Text>{address.line1 || 'empty address'}</Text>
          <Text onPress={() => onAddressChange(mockTypedAddress)}>type address</Text>
        </RNView>
      );
    },
  };
});

jest.mock('@app/utils/helper', () => ({
  isIos: false,
}));

const mockCreateCard = jest.fn();
let mockStepOverride: number | undefined;
const mockGoBack = jest.fn();

const mockAddress = {
  firstName: 'Satoshi',
  lastName: 'Nakamoto',
  line1: '123 Main Street',
  line2: 'Apt 4B',
  city: 'New York',
  region: 'NY',
  postalCode: '10001',
  countryCode: 'US',
};

const mockUseCardData = jest.fn();
jest.mock('@app/hooks/use-card-data', () => ({
  useCardData: () => mockUseCardData(),
}));

const mockShowOrderPlaced = jest.fn();
const mockUseCardActivation = jest.fn();
jest.mock('@app/hooks/use-card-activation', () => ({
  useCardActivation: (options?: Record<string, unknown>) => mockUseCardActivation(options),
}));

const mockUseShippingAddressData = jest.fn();
jest.mock('@app/screens/card-screen/card-shipping-address-screen/hooks', () => ({
  useShippingAddressData: () => mockUseShippingAddressData(),
}));

jest.mock('@app/screens/card-screen/order-card-screens/hooks', () => {
  const actual = jest.requireActual('@app/screens/card-screen/order-card-screens/hooks');
  return {
    ...actual,
    useCreateCard: () => ({ createCard: mockCreateCard }),
    useOrderCardFlow: (params: unknown) => {
      const flow = actual.useOrderCardFlow(params);
      return mockStepOverride === undefined ? flow : { ...flow, step: mockStepOverride };
    },
  };
});

// What the screen hands its step and layout components is part of the contract under
// test: record the props of each render, then render the real component with them.
const mockShippingStep = jest.fn();
jest.mock('@app/screens/card-screen/order-card-screens/steps', () => {
  const actual = jest.requireActual('@app/screens/card-screen/order-card-screens/steps');
  return {
    ...actual,
    ShippingStep: (props: Record<string, unknown>) => {
      mockShippingStep(props);
      return jest.requireActual('react').createElement(actual.ShippingStep, props);
    },
  };
});

const mockSteppedCardLayout = jest.fn();
jest.mock('@app/screens/card-screen/stepped-card-layout', () => {
  const actual = jest.requireActual('@app/screens/card-screen/stepped-card-layout');
  return {
    ...actual,
    SteppedCardLayout: (props: Record<string, unknown>) => {
      mockSteppedCardLayout(props);
      return jest.requireActual('react').createElement(actual.SteppedCardLayout, props);
    },
  };
});

/** The props of the most recent render of a recorded component. */
const latestProps = (recorder: jest.Mock) => {
  expect(recorder).toHaveBeenCalled();
  return { props: recorder.mock.lastCall?.[0] };
};
const shippingStep = () => latestProps(mockShippingStep);
const steppedCardLayout = () => latestProps(mockSteppedCardLayout);

const mockNavigate = jest.fn();
const mockReplace = jest.fn();
const mockAddListener = jest.fn().mockReturnValue(jest.fn());

jest.mock('@react-navigation/native', () => {
  const actualNav = jest.requireActual('@react-navigation/native');
  return {
    ...actualNav,
    useNavigation: () => ({
      navigate: mockNavigate,
      replace: mockReplace,
      goBack: mockGoBack,
      addListener: mockAddListener,
    }),
  };
});

describe('OrderCardScreen', () => {
  beforeEach(() => {
    loadLocale('en');
    jest.clearAllMocks();
    mockAddListener.mockReturnValue(jest.fn());
    mockStepOverride = undefined;
    mockCreateCard.mockResolvedValue({
      id: 'new-card',
      lastFour: '1234',
      cardType: 'PHYSICAL',
    });
    mockUseCardData.mockReturnValue({
      card: { id: 'card-1' },
      hasPhysicalCard: false,
      applicationId: 'app-123',
      loading: false,
      error: undefined,
      refetch: jest.fn(),
    });
    mockUseCardActivation.mockReturnValue({
      showOrderPlaced: mockShowOrderPlaced,
    });
    mockUseShippingAddressData.mockReturnValue({
      initialAddress: mockAddress,
      kycAddress: null,
      phone: '+1234567890',
      loading: false,
    });
    mockIsFormValid = true;
  });

  afterEach(async () => {
    await flushEffects();
  });

  describe('rendering', () => {
    it('renders without crashing', async () => {
      const { toJSON } = await render(
        <ContextForScreen>
          <OrderCardScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      expect(toJSON()).toBeTruthy();
    });

    it('renders at step 1 with shipping content', async () => {
      const { getByText } = await render(
        <ContextForScreen>
          <OrderCardScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      expect(getByText('Order your physical card')).toBeTruthy();
    });

    /** The design draws the shipping step with its title alone. */
    it('shows the shipping step without a subtitle', async () => {
      const { queryByText } = await render(
        <ContextForScreen>
          <OrderCardScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      expect(queryByText(/delivered to your address/)).toBeNull();
    });

    it('displays continue button', async () => {
      const { getByText } = await render(
        <ContextForScreen>
          <OrderCardScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      expect(getByText('Continue')).toBeTruthy();
    });
  });

  describe('step 1 - shipping', () => {
    /** A new address, never the one on file, with the tip first (D42, D123). */
    it('opens with the privacy tip and an empty address form', async () => {
      const { getByText, queryByText } = await render(
        <ContextForScreen>
          <OrderCardScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      expect(getByText('Privacy tip')).toBeTruthy();
      expect(getByText('empty address')).toBeTruthy();
      expect(queryByText('123 Main Street')).toBeNull();
    });

    /** Until the API returns it (blink-wip#2279) there is no KYC address to offer. */
    it('offers no KYC address while there is none', async () => {
      const { queryByRole } = await render(
        <ContextForScreen>
          <OrderCardScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      expect(queryByRole('checkbox', { name: 'Use KYC address as shipping address' })).toBeNull();
    });

    it('keeps Continue disabled until the form is complete', async () => {
      mockIsFormValid = false;
      const { getByText, queryByText } = await render(
        <ContextForScreen>
          <OrderCardScreen />
        </ContextForScreen>,
      );

      await flushEffects();
      await act(async () => {
        await fireEvent.press(getByText('Continue'));
      });

      expect(queryByText('Confirm your order')).toBeNull();
    });

    it('offers the courier', async () => {
      const { getByText } = await render(
        <ContextForScreen>
          <OrderCardScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      expect(getByText('Courier delivery')).toBeTruthy();
      expect(getByText('3-7 business days')).toBeTruthy();
    });

    it('advances to step 2 on continue press', async () => {
      const { getByText } = await render(
        <ContextForScreen>
          <OrderCardScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      await act(async () => {
        await fireEvent.press(getByText('Continue'));
      });

      expect(getByText('Confirm your order')).toBeTruthy();
    });
  });

  describe('step 2 - confirm', () => {
    const advanceToStep2 = async (getByText: Awaited<ReturnType<typeof render>>['getByText']) => {
      await act(async () => {
        await fireEvent.press(getByText('Continue'));
      });
    };

    it('displays confirm content', async () => {
      const { getByText } = await render(
        <ContextForScreen>
          <OrderCardScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      await advanceToStep2(getByText);

      expect(getByText('Confirm your order')).toBeTruthy();
      expect(getByText('Order summary')).toBeTruthy();
    });

    it('displays place order button', async () => {
      const { getByText } = await render(
        <ContextForScreen>
          <OrderCardScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      await advanceToStep2(getByText);

      expect(getByText('Place order')).toBeTruthy();
    });

    it('calls createCard and hands the confirmation to the card activation on submit', async () => {
      const { getByText } = await render(
        <ContextForScreen>
          <OrderCardScreen />
        </ContextForScreen>,
      );

      await flushEffects();
      await act(async () => {
        await fireEvent.press(getByText('type address'));
      });

      await advanceToStep2(getByText);

      await act(async () => {
        await fireEvent.press(getByText('Place order'));
      });

      expect(mockCreateCard).toHaveBeenCalledWith({
        applicationId: 'app-123',
        shippingAddress: { ...mockTypedAddress, phoneNumber: '+1234567890' },
      });

      expect(mockShowOrderPlaced).toHaveBeenCalledWith({
        title: 'Your physical card is on the way!',
        subtitle: 'Order for delivery of your Blink Card has been submitted.',
        buttonLabel: 'Create PIN',
        navigateTo: 'cardCreatePinScreen',
        iconName: 'delivery',
        iconColor: expect.any(String),
        isWalletPrimary: true,
        lastFour: '1234',
        cardId: 'new-card',
      });
      expect(mockReplace).not.toHaveBeenCalled();
    });

    it("hands the confirmation over while the activation's first read is out", async () => {
      mockUseCardActivation.mockReturnValue({
        isPending: false,
        isWaiting: true,
        showOrderPlaced: mockShowOrderPlaced,
      });
      const { getByText } = await render(
        <ContextForScreen>
          <OrderCardScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      await advanceToStep2(getByText);

      await act(async () => {
        await fireEvent.press(getByText('Place order'));
      });

      expect(mockShowOrderPlaced).toHaveBeenCalledWith({
        title: 'Your physical card is on the way!',
        subtitle: 'Order for delivery of your Blink Card has been submitted.',
        buttonLabel: 'Create PIN',
        navigateTo: 'cardCreatePinScreen',
        iconName: 'delivery',
        iconColor: expect.any(String),
        isWalletPrimary: true,
        lastFour: '1234',
        cardId: 'new-card',
      });
      expect(mockReplace).not.toHaveBeenCalled();
      expect(mockUseCardActivation).toHaveBeenCalledWith(undefined);
    });

    it("places the order once while the confirmation waits for the activation's first read", async () => {
      let showConfirmation: () => void = () => undefined;
      mockShowOrderPlaced.mockReturnValue(
        new Promise<void>((resolve) => {
          showConfirmation = resolve;
        }),
      );
      mockUseCardActivation.mockReturnValue({
        isPending: false,
        isWaiting: true,
        showOrderPlaced: mockShowOrderPlaced,
      });
      const { getByText, getByRole } = await render(
        <ContextForScreen>
          <OrderCardScreen />
        </ContextForScreen>,
      );

      await flushEffects();
      await advanceToStep2(getByText);
      const placeOrder = getByRole('button', { name: 'Place order' });

      await act(async () => {
        await fireEvent.press(placeOrder);
        await fireEvent.press(placeOrder);
      });
      expect(placeOrder).toBeDisabled();
      await act(async () => {
        await fireEvent.press(placeOrder);
      });

      expect(mockCreateCard).toHaveBeenCalledTimes(1);
      expect(mockShowOrderPlaced).toHaveBeenCalledTimes(1);

      await act(async () => {
        showConfirmation();
      });
    });

    /** The confirmation is held while something covers the screen. */
    it('only shows the confirmation again when the order placed is pressed again', async () => {
      const { getByText, getByRole } = await render(
        <ContextForScreen>
          <OrderCardScreen />
        </ContextForScreen>,
      );

      await flushEffects();
      await act(async () => {
        await fireEvent.press(getByText('type address'));
      });
      await advanceToStep2(getByText);
      const placeOrder = getByRole('button', { name: 'Place order' });

      await act(async () => {
        await fireEvent.press(placeOrder);
      });
      await act(async () => {
        await fireEvent.press(placeOrder);
      });

      expect(mockCreateCard).toHaveBeenCalledTimes(1);
      expect(mockShowOrderPlaced).toHaveBeenCalledTimes(2);
      expect(mockShowOrderPlaced.mock.calls[1]).toEqual(mockShowOrderPlaced.mock.calls[0]);
    });

    it('does not navigate when createCard fails', async () => {
      mockCreateCard.mockResolvedValue(null);

      const { getByText } = await render(
        <ContextForScreen>
          <OrderCardScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      await advanceToStep2(getByText);

      await act(async () => {
        await fireEvent.press(getByText('Place order'));
      });

      expect(mockCreateCard).toHaveBeenCalled();
      expect(mockReplace).not.toHaveBeenCalled();
      expect(mockShowOrderPlaced).not.toHaveBeenCalled();
    });
  });

  /** The cards are read again once the order lands, while its confirmation waits for
   *  the activation. */
  describe('a read of the cards that fails once the order went through', () => {
    it('keeps the member on the order, never sent back', async () => {
      mockShowOrderPlaced.mockReturnValue(new Promise(() => {}));
      const { getByText, rerender } = await render(
        <ContextForScreen>
          <OrderCardScreen />
        </ContextForScreen>,
      );
      await flushEffects();
      await act(async () => {
        await fireEvent.press(getByText('Continue'));
      });
      await act(async () => {
        await fireEvent.press(getByText('Place order'));
      });

      mockUseCardData.mockReturnValue({
        card: { id: 'card-1' },
        hasPhysicalCard: true,
        applicationId: 'app-123',
        loading: false,
        error: new Error('Network request failed'),
        refetch: jest.fn(),
      });
      await rerender(
        <ContextForScreen>
          <OrderCardScreen />
        </ContextForScreen>,
      );
      await flushEffects();

      expect(mockGoBack).not.toHaveBeenCalled();
    });
  });

  describe('complete flow', () => {
    it('navigates through all steps and submits', async () => {
      const { getByText } = await render(
        <ContextForScreen>
          <OrderCardScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      expect(getByText('Order your physical card')).toBeTruthy();

      await act(async () => {
        await fireEvent.press(getByText('Continue'));
      });

      expect(getByText('Confirm your order')).toBeTruthy();

      await act(async () => {
        await fireEvent.press(getByText('Place order'));
      });

      expect(mockShowOrderPlaced).toHaveBeenCalledTimes(1);
    });
  });

  describe('loading state', () => {
    it('shows spinner when card data is loading', async () => {
      mockUseCardData.mockReturnValue({
        card: undefined,
        hasPhysicalCard: false,
        applicationId: null,
        loading: true,
        error: undefined,
        refetch: jest.fn(),
      });

      const { getByTestId, queryByText } = await render(
        <ContextForScreen>
          <OrderCardScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      expect(getByTestId('activity-indicator')).toBeTruthy();
      expect(queryByText('Order your physical card')).toBeNull();
    });

    it('shows spinner when address data is loading', async () => {
      mockUseShippingAddressData.mockReturnValue({
        initialAddress: null,
        phone: '',
        loading: true,
      });

      const { getByTestId, queryByText } = await render(
        <ContextForScreen>
          <OrderCardScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      expect(getByTestId('activity-indicator')).toBeTruthy();
      expect(queryByText('Order your physical card')).toBeNull();
    });
  });

  describe('error states', () => {
    it('navigates back when card query fails', async () => {
      mockUseCardData.mockReturnValue({
        card: undefined,
        hasPhysicalCard: false,
        applicationId: null,
        loading: false,
        error: new Error('Card query failed'),
        refetch: jest.fn(),
      });

      await render(
        <ContextForScreen>
          <OrderCardScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      expect(mockGoBack).toHaveBeenCalled();
    });

    it('navigates back when applicationId is null', async () => {
      mockUseCardData.mockReturnValue({
        card: { id: 'card-1' },
        hasPhysicalCard: false,
        applicationId: null,
        loading: false,
        error: undefined,
        refetch: jest.fn(),
      });

      await render(
        <ContextForScreen>
          <OrderCardScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      expect(mockGoBack).toHaveBeenCalled();
    });
  });

  describe('custom shipping address', () => {
    const customAddress = {
      ...mockAddress,
      firstName: 'Hal',
      lastName: 'Finney',
      line1: '1 Elm Street',
      line2: '',
    };

    // The form is where the order starts: the KYC address is only a choice (D42, D123).
    const renderOnCustomAddress = async () => {
      const utils = await render(
        <ContextForScreen>
          <OrderCardScreen />
        </ContextForScreen>,
      );
      await flushEffects();
      return utils;
    };

    it('keeps continue disabled while the custom address form is invalid', async () => {
      await renderOnCustomAddress();

      await act(async () => {
        shippingStep().props.onFormValidityChange(false);
      });

      expect(shippingStep().props.useKycAddress).toBe(false);
      expect(steppedCardLayout().props.isButtonDisabled).toBe(true);
    });

    it('submits the custom address once the form is valid', async () => {
      const { getByText } = await renderOnCustomAddress();

      await act(async () => {
        shippingStep().props.onCustomAddressChange(customAddress);
      });

      expect(steppedCardLayout().props.isButtonDisabled).toBe(false);

      await act(async () => {
        await fireEvent.press(getByText('Continue'));
      });

      expect(getByText('1 Elm Street')).toBeTruthy();
      expect(getByText('Hal Finney')).toBeTruthy();

      await act(async () => {
        await fireEvent.press(getByText('Place order'));
      });

      expect(mockCreateCard).toHaveBeenCalledWith({
        applicationId: 'app-123',
        shippingAddress: { ...customAddress, phoneNumber: '+1234567890' },
      });
      expect(mockShowOrderPlaced).toHaveBeenCalledTimes(1);
    });
  });

  describe('no registered address', () => {
    it('starts on an empty address form with continue disabled', async () => {
      mockIsFormValid = false;
      mockUseShippingAddressData.mockReturnValue({
        initialAddress: null,
        kycAddress: null,
        phone: '',
        loading: false,
      });

      await render(
        <ContextForScreen>
          <OrderCardScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      const step = shippingStep();
      expect(step.props.kycAddress).toBeNull();
      expect(step.props.useKycAddress).toBe(false);
      // With no cardholder on file the draft has no name to carry over
      expect(step.props.customAddress).toEqual(
        expect.objectContaining({ firstName: '', lastName: '', line1: '' }),
      );
      expect(steppedCardLayout().props.isButtonDisabled).toBe(true);
    });
  });

  describe('confirm button state', () => {
    it('is disabled and loading while the card is being created', async () => {
      mockCreateCard.mockReturnValue(new Promise(() => {}));

      await render(
        <ContextForScreen>
          <OrderCardScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      await act(async () => {
        steppedCardLayout().props.onButtonPress();
      });
      // The button shows a spinner instead of its label while the order is placed
      await act(async () => {
        steppedCardLayout().props.onButtonPress();
      });

      const layout = steppedCardLayout();
      expect(mockCreateCard).toHaveBeenCalledTimes(1);
      expect(layout.props.currentStep).toBe(2);
      expect(layout.props.isButtonDisabled).toBe(true);
      expect(layout.props.loading).toBe(true);
    });

    it('does not create a card without an application id', async () => {
      mockUseCardData.mockReturnValue({
        card: { id: 'card-1' },
        hasPhysicalCard: false,
        applicationId: null,
        loading: false,
        error: undefined,
        refetch: jest.fn(),
      });

      const { getByText } = await render(
        <ContextForScreen>
          <OrderCardScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      await act(async () => {
        await fireEvent.press(getByText('Continue'));
      });

      const layout = steppedCardLayout();
      expect(layout.props.isButtonDisabled).toBe(true);

      // The button is disabled, so call its handler directly to reach the guard
      await act(async () => {
        await layout.props.onButtonPress();
      });

      expect(mockCreateCard).not.toHaveBeenCalled();
      expect(mockReplace).not.toHaveBeenCalled();
    });
  });

  describe('error toasts', () => {
    it('shows the card query error as a warning', async () => {
      mockUseCardData.mockReturnValue({
        card: undefined,
        hasPhysicalCard: false,
        applicationId: null,
        loading: false,
        error: new Error('Card query failed'),
        refetch: jest.fn(),
      });

      await render(
        <ContextForScreen>
          <OrderCardScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      expect(toastShow).toHaveBeenCalledTimes(1);
      expect(toastShow).toHaveBeenCalledWith(
        expect.objectContaining({ message: 'Card query failed', type: 'warning' }),
      );
      expect(mockGoBack).toHaveBeenCalledTimes(1);
    });

    it('shows the create-failed warning when there is no application id', async () => {
      mockUseCardData.mockReturnValue({
        card: { id: 'card-1' },
        hasPhysicalCard: false,
        applicationId: null,
        loading: false,
        error: undefined,
        refetch: jest.fn(),
      });

      await render(
        <ContextForScreen>
          <OrderCardScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      expect(toastShow).toHaveBeenCalledWith(
        expect.objectContaining({
          message: 'Failed to order your physical card. Please try again.',
          type: 'warning',
        }),
      );
    });

    it('handles the error only once across re-renders', async () => {
      mockUseCardData.mockReturnValue({
        card: undefined,
        hasPhysicalCard: false,
        applicationId: null,
        loading: false,
        error: new Error('Card query failed'),
        refetch: jest.fn(),
      });

      const { rerender } = await render(
        <ContextForScreen>
          <OrderCardScreen />
        </ContextForScreen>,
      );
      await flushEffects();

      mockUseCardData.mockReturnValue({
        card: undefined,
        hasPhysicalCard: false,
        applicationId: null,
        loading: false,
        error: new Error('Another failure'),
        refetch: jest.fn(),
      });
      await rerender(
        <ContextForScreen>
          <OrderCardScreen />
        </ContextForScreen>,
      );
      await flushEffects();

      expect(toastShow).toHaveBeenCalledTimes(1);
      expect(mockGoBack).toHaveBeenCalledTimes(1);
    });

    it('does not handle errors while card data is still loading', async () => {
      mockUseCardData.mockReturnValue({
        card: undefined,
        hasPhysicalCard: false,
        applicationId: null,
        loading: true,
        error: new Error('Card query failed'),
        refetch: jest.fn(),
      });

      await render(
        <ContextForScreen>
          <OrderCardScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      expect(toastShow).not.toHaveBeenCalled();
      expect(mockGoBack).not.toHaveBeenCalled();
    });
  });

  describe('unknown step', () => {
    it('throws when the flow reports a step it does not know', async () => {
      mockStepOverride = 3;
      const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});

      await expect(
        render(
          <ContextForScreen>
            <OrderCardScreen />
          </ContextForScreen>,
        ),
      ).rejects.toThrow('Unknown step: 3');

      consoleError.mockRestore();
    });
  });

  /** The KYC address, once the API returns it, is a choice the member can make. */
  describe('the KYC address', () => {
    beforeEach(() => {
      mockUseShippingAddressData.mockReturnValue({
        initialAddress: mockAddress,
        kycAddress: mockAddress,
        phone: '+1234567890',
        loading: false,
      });
      mockIsFormValid = false;
    });

    it('is offered unticked', async () => {
      const { getByRole } = await render(
        <ContextForScreen>
          <OrderCardScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      expect(
        getByRole('checkbox', { name: 'Use KYC address as shipping address' }).props
          .accessibilityState,
      ).toMatchObject({ checked: false });
    });

    it('is sent once chosen, with no form to fill in', async () => {
      const { getByRole, getByText } = await render(
        <ContextForScreen>
          <OrderCardScreen />
        </ContextForScreen>,
      );

      await flushEffects();
      await act(async () => {
        await fireEvent.press(
          getByRole('checkbox', { name: 'Use KYC address as shipping address' }),
        );
      });
      await act(async () => {
        await fireEvent.press(getByText('Continue'));
      });
      await act(async () => {
        await fireEvent.press(getByText('Place order'));
      });

      expect(mockCreateCard).toHaveBeenCalledWith({
        applicationId: 'app-123',
        shippingAddress: { ...mockAddress, phoneNumber: '+1234567890' },
      });
    });
  });
});
