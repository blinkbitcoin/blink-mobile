import { loadLocale } from '@app/i18n/i18n-util.sync';
import { ReplaceCardScreen } from '@app/screens/card-screen/replace-card-screens/replace-card-screen';
import { EMPTY_ADDRESS } from '@app/screens/card-screen/types';
import { toastShow } from '@app/utils/toast';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type React from 'react';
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

jest.mock(
  '@app/utils/address-metadata',
  () =>
    jest.requireActual<
      typeof import('../../../../__tests__/screens/card-screen/helpers/mock-address-metadata')
    >('../../../../__tests__/screens/card-screen/helpers/mock-address-metadata')
      .mockAddressMetadata,
);

jest.mock('@app/screens/card-screen/utils', () => ({
  ...jest.requireActual<typeof import('@app/screens/card-screen/utils/address')>(
    '@app/screens/card-screen/utils/address',
  ),
  ...jest.requireActual<typeof import('@app/screens/card-screen/utils/address-labels')>(
    '@app/screens/card-screen/utils/address-labels',
  ),
  addressToLines: jest.requireActual<
    typeof import('../../../../__tests__/screens/card-screen/helpers/mock-address-utils')
  >('../../../../__tests__/screens/card-screen/helpers/mock-address-utils').mockAddressToLines,
}));

jest.mock('@app/utils/helper', () => ({
  isIos: false,
}));

jest.mock('@app/utils/toast', () => ({
  toastShow: jest.fn(),
}));

const mockCardReplace = jest.fn();
const mockLockCard = jest.fn();
const mockCardDataOverride = jest.fn();
const mockShippingOverride = jest.fn();
const mockHookLoading = { replace: false, lock: false };

jest.mock('@app/hooks/use-card-data', () => ({
  useCardData: () => mockCardDataOverride() ?? { card: { id: 'card-123', cardType: 'PHYSICAL' } },
}));

jest.mock('@app/screens/card-screen/card-shipping-address-screen/hooks', () => ({
  useShippingAddressData: () =>
    mockShippingOverride() ?? {
      initialAddress: {
        firstName: 'Satoshi',
        lastName: 'Nakamoto',
        line1: '123 Main Street',
        line2: 'Apt 4B',
        city: 'New York',
        region: 'NY',
        postalCode: '10001',
        countryCode: 'US',
      },
      loading: false,
    },
}));

const mockFlowOverride = jest.fn();

jest.mock('@app/screens/card-screen/replace-card-screens/hooks', () => {
  const actual = jest.requireActual<
    typeof import('@app/screens/card-screen/replace-card-screens/hooks')
  >('@app/screens/card-screen/replace-card-screens/hooks');
  return {
    ...actual,
    useReplaceCard: () => ({
      replaceCard: mockCardReplace,
      loading: mockHookLoading.replace,
    }),
    useLockCard: () => ({ lockCard: mockLockCard, loading: mockHookLoading.lock }),
    useReplaceCardFlow: (
      params: Parameters<typeof actual.useReplaceCardFlow>[0],
    ): ReturnType<typeof actual.useReplaceCardFlow> => {
      const flow = actual.useReplaceCardFlow(params);
      return mockFlowOverride(flow, params) ?? flow;
    },
  };
});

jest.mock('@app/graphql/generated', () => ({
  ...jest.requireActual('@app/graphql/generated'),
  CardType: { Virtual: 'VIRTUAL', Physical: 'PHYSICAL' },
}));

/** Both stay real; the recorders only capture the props the screen hands them. */
const mockDeliveryStep = jest.fn();
jest.mock('@app/screens/card-screen/replace-card-screens/steps', () => {
  const actual = jest.requireActual('@app/screens/card-screen/replace-card-screens/steps');
  return {
    ...actual,
    DeliveryStep: (props: Record<string, unknown>) => {
      mockDeliveryStep(props);
      return jest.requireActual('react').createElement(actual.DeliveryStep, props);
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
const deliveryStep = () => latestProps(mockDeliveryStep);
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
      addListener: mockAddListener,
    }),
    useRoute: () => ({ params: { cardId: 'card-123' } }),
  };
});

describe('ReplaceCardScreen', () => {
  beforeEach(() => {
    loadLocale('en');
    jest.clearAllMocks();
    mockCardDataOverride.mockReturnValue(undefined);
    mockShippingOverride.mockReturnValue(undefined);
    mockFlowOverride.mockReturnValue(undefined);
    mockHookLoading.replace = false;
    mockHookLoading.lock = false;
    mockAddListener.mockReturnValue(jest.fn());
    mockCardReplace.mockResolvedValue({
      id: 'replacement-card',
      lastFour: '4321',
      cardType: 'VIRTUAL',
    });
    mockLockCard.mockResolvedValue(true);
  });

  afterEach(async () => {
    await flushEffects();
  });

  describe('rendering', () => {
    it('renders without crashing', async () => {
      const { toJSON } = await render(
        <ContextForScreen>
          <ReplaceCardScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      expect(toJSON()).toBeTruthy();
    });

    it('renders at step 1 with report issue content', async () => {
      const { getByText } = await render(
        <ContextForScreen>
          <ReplaceCardScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      expect(getByText('Report card Issue')).toBeTruthy();
    });

    it('displays continue button', async () => {
      const { getByText } = await render(
        <ContextForScreen>
          <ReplaceCardScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      expect(getByText('Continue')).toBeTruthy();
    });
  });

  describe('step 1 - report issue', () => {
    it('displays issue options', async () => {
      const { getByText } = await render(
        <ContextForScreen>
          <ReplaceCardScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      expect(getByText('Lost card')).toBeTruthy();
      expect(getByText('Stolen card')).toBeTruthy();
      expect(getByText('Damaged card')).toBeTruthy();
    });

    it('selects Damaged and advances to step 2 (delivery for physical)', async () => {
      const { getByText } = await render(
        <ContextForScreen>
          <ReplaceCardScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      await act(async () => {
        await fireEvent.press(getByText('Damaged card'));
      });

      await act(async () => {
        await fireEvent.press(getByText('Continue'));
      });

      expect(getByText('Delivery options')).toBeTruthy();
    });
  });

  describe('lock on lost/stolen', () => {
    it('calls lockCard when Lost selected and Continue pressed', async () => {
      const { getByText } = await render(
        <ContextForScreen>
          <ReplaceCardScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      await act(async () => {
        await fireEvent.press(getByText('Lost card'));
      });

      await act(async () => {
        await fireEvent.press(getByText('Continue'));
      });

      expect(mockLockCard).toHaveBeenCalledWith('card-123');

      expect(getByText('Delivery options')).toBeTruthy();
    });

    it('calls lockCard when Stolen selected', async () => {
      const { getByText } = await render(
        <ContextForScreen>
          <ReplaceCardScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      await act(async () => {
        await fireEvent.press(getByText('Stolen card'));
      });

      await act(async () => {
        await fireEvent.press(getByText('Continue'));
      });

      expect(mockLockCard).toHaveBeenCalledWith('card-123');

      expect(getByText('Delivery options')).toBeTruthy();
    });

    it('does NOT call lockCard when Damaged selected', async () => {
      const { getByText } = await render(
        <ContextForScreen>
          <ReplaceCardScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      await act(async () => {
        await fireEvent.press(getByText('Damaged card'));
      });

      await act(async () => {
        await fireEvent.press(getByText('Continue'));
      });

      expect(mockLockCard).not.toHaveBeenCalled();
    });

    it('stays on step 1 when lock fails', async () => {
      mockLockCard.mockResolvedValueOnce(false);

      const { getByText, queryByText } = await render(
        <ContextForScreen>
          <ReplaceCardScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      await act(async () => {
        await fireEvent.press(getByText('Lost card'));
      });

      await act(async () => {
        await fireEvent.press(getByText('Continue'));
      });

      expect(mockLockCard).toHaveBeenCalledWith('card-123');
      expect(queryByText('Delivery options')).toBeNull();
      expect(getByText('Report card Issue')).toBeTruthy();
    });
  });

  describe('step 2 - delivery (physical)', () => {
    const advanceToStep2 = async (getByText: Awaited<ReturnType<typeof render>>['getByText']) => {
      await act(async () => {
        await fireEvent.press(getByText('Damaged card'));
      });

      await act(async () => {
        await fireEvent.press(getByText('Continue'));
      });
    };

    it('displays delivery options after advancing from step 1', async () => {
      const { getByText } = await render(
        <ContextForScreen>
          <ReplaceCardScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      await advanceToStep2(getByText);

      expect(getByText('Standard delivery')).toBeTruthy();
      expect(getByText('Express delivery')).toBeTruthy();
    });
  });

  describe('step 3 - confirm', () => {
    const advanceToStep3 = async (getByText: Awaited<ReturnType<typeof render>>['getByText']) => {
      await act(async () => {
        await fireEvent.press(getByText('Damaged card'));
      });

      await act(async () => {
        await fireEvent.press(getByText('Continue'));
      });

      await act(async () => {
        await fireEvent.press(getByText('Standard delivery'));
      });

      await act(async () => {
        await fireEvent.press(getByText('Continue'));
      });
    };

    it('displays confirm content after completing flow', async () => {
      const { getByText } = await render(
        <ContextForScreen>
          <ReplaceCardScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      await advanceToStep3(getByText);

      expect(getByText('Confirm replacement')).toBeTruthy();
      expect(getByText('Request summary')).toBeTruthy();
    });

    it('submits and navigates to status screen', async () => {
      mockCardReplace.mockResolvedValueOnce({
        id: 'replacement-card',
        lastFour: '4321',
        cardType: 'VIRTUAL',
      });

      const { getByText } = await render(
        <ContextForScreen>
          <ReplaceCardScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      await advanceToStep3(getByText);

      await act(async () => {
        await fireEvent.press(getByText('Submit request'));
      });

      expect(mockCardReplace).toHaveBeenCalledWith('card-123');
      expect(mockReplace).toHaveBeenCalledWith('cardStatusScreen', {
        title: 'Your new card is on the way!',
        subtitle: 'Order for delivery of your Blink Card has been submitted.',
        buttonLabel: 'Dashboard',
        navigateTo: 'cardDashboardScreen',
        iconName: 'delivery',
        iconColor: expect.any(String),
        lastFour: '4321',
        cardId: 'replacement-card',
      });
    });

    it('stays on screen when replace fails', async () => {
      mockCardReplace.mockResolvedValueOnce(null);

      const { getByText } = await render(
        <ContextForScreen>
          <ReplaceCardScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      await advanceToStep3(getByText);

      await act(async () => {
        await fireEvent.press(getByText('Submit request'));
      });

      expect(mockCardReplace).toHaveBeenCalledWith('card-123');
      expect(mockReplace).not.toHaveBeenCalled();
    });
  });

  describe('virtual card flow', () => {
    beforeEach(() => {
      jest
        .spyOn(
          jest.requireMock('@app/hooks/use-card-data') as {
            useCardData: () => { card: { id: string; cardType: string } };
          },
          'useCardData',
        )
        .mockReturnValue({ card: { id: 'card-123', cardType: 'VIRTUAL' } });
    });

    afterEach(() => {
      jest.restoreAllMocks();
    });

    it('skips delivery step: ReportIssue then Confirm directly', async () => {
      const { getByText, queryByText } = await render(
        <ContextForScreen>
          <ReplaceCardScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      expect(getByText('Report card Issue')).toBeTruthy();

      await act(async () => {
        await fireEvent.press(getByText('Damaged card'));
      });

      await act(async () => {
        await fireEvent.press(getByText('Continue'));
      });

      expect(queryByText('Delivery options')).toBeNull();
      expect(getByText('Confirm replacement')).toBeTruthy();
    });
  });

  describe('loading', () => {
    it('shows only a spinner while the card is loading', async () => {
      mockCardDataOverride.mockReturnValue({ card: undefined, loading: true });

      const { queryByText } = await render(
        <ContextForScreen>
          <ReplaceCardScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      const spinners = screen.container.queryAll((node) => node.type === 'ActivityIndicator');
      expect(spinners).toHaveLength(1);
      expect(spinners[0].props.size).toBe('large');
      expect(mockSteppedCardLayout).not.toHaveBeenCalled();
      expect(queryByText('Report card Issue')).toBeNull();
    });

    it('shows only a spinner while the shipping address is loading', async () => {
      mockShippingOverride.mockReturnValue({ initialAddress: null, loading: true });

      const { queryByText } = await render(
        <ContextForScreen>
          <ReplaceCardScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      expect(mockSteppedCardLayout).not.toHaveBeenCalled();
      expect(queryByText('Report card Issue')).toBeNull();
    });

    it('marks the layout as loading while the card is being replaced', async () => {
      mockHookLoading.replace = true;

      await render(
        <ContextForScreen>
          <ReplaceCardScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      expect(steppedCardLayout().props.loading).toBe(true);
    });

    it('marks the layout as loading while the card is being locked', async () => {
      mockHookLoading.lock = true;

      await render(
        <ContextForScreen>
          <ReplaceCardScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      expect(steppedCardLayout().props.loading).toBe(true);
    });

    it('is not loading when neither replace nor lock is in flight', async () => {
      await render(
        <ContextForScreen>
          <ReplaceCardScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      expect(steppedCardLayout().props.loading).toBe(false);
    });
  });

  describe('step layout', () => {
    it('labels all three steps and disables Continue until an issue is picked', async () => {
      await render(
        <ContextForScreen>
          <ReplaceCardScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      const layout = steppedCardLayout();
      expect(layout.props.steps).toEqual(['Report Issue', 'Delivery', 'Confirm']);
      expect(layout.props.currentStep).toBe(1);
      expect(layout.props.icon).toBe('report-flag');
      expect(layout.props.isButtonDisabled).toBe(true);
    });

    it('does nothing when Continue is triggered with no issue selected', async () => {
      const { getByText } = await render(
        <ContextForScreen>
          <ReplaceCardScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      await act(async () => {
        await steppedCardLayout().props.onButtonPress();
      });

      expect(mockLockCard).not.toHaveBeenCalled();
      expect(getByText('Report card Issue')).toBeTruthy();
      expect(steppedCardLayout().props.currentStep).toBe(1);
    });

    it('asks to choose a delivery speed until one is selected', async () => {
      const { getByText } = await render(
        <ContextForScreen>
          <ReplaceCardScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      await act(async () => {
        await fireEvent.press(getByText('Damaged card'));
      });
      await act(async () => {
        await fireEvent.press(getByText('Continue'));
      });

      const layout = steppedCardLayout();
      expect(layout.props.buttonLabel).toBe('Choose delivery speed');
      expect(layout.props.isButtonDisabled).toBe(true);
      expect(layout.props.icon).toBe('delivery');

      await act(async () => {
        await fireEvent.press(getByText('Express delivery'));
      });

      expect(steppedCardLayout().props.buttonLabel).toBe('Continue');
      expect(steppedCardLayout().props.isButtonDisabled).toBe(false);
    });

    it('shows no confirm content when a physical card reaches Confirm without a delivery', async () => {
      const { getByText, queryByText } = await render(
        <ContextForScreen>
          <ReplaceCardScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      await act(async () => {
        await fireEvent.press(getByText('Damaged card'));
      });
      await act(async () => {
        await fireEvent.press(getByText('Continue'));
      });
      // The button is disabled, so call its handler directly to reach Confirm without a delivery
      await act(async () => {
        steppedCardLayout().props.onButtonPress();
      });

      expect(getByText('Confirm replacement')).toBeTruthy();
      expect(queryByText('Request summary')).toBeNull();
    });

    it('shows no confirm content when Confirm is reached without an issue', async () => {
      mockFlowOverride.mockImplementation(
        (flow: { stepNumber: number }) =>
          ({ ...flow, currentStep: 'Confirm', stepNumber: 3 }) as typeof flow,
      );

      const { getByText, queryByText } = await render(
        <ContextForScreen>
          <ReplaceCardScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      expect(getByText('Confirm replacement')).toBeTruthy();
      expect(queryByText('Request summary')).toBeNull();
    });
  });

  describe('missing data', () => {
    it('treats a missing card as physical', async () => {
      mockCardDataOverride.mockReturnValue({ card: undefined, loading: false });

      await render(
        <ContextForScreen>
          <ReplaceCardScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      expect(steppedCardLayout().props.steps).toHaveLength(3);
    });

    it('passes an empty registered address to delivery when none is saved', async () => {
      mockShippingOverride.mockReturnValue({ initialAddress: null, loading: false });

      const { getByText } = await render(
        <ContextForScreen>
          <ReplaceCardScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      await act(async () => {
        await fireEvent.press(getByText('Damaged card'));
      });
      await act(async () => {
        await fireEvent.press(getByText('Continue'));
      });

      const delivery = deliveryStep();
      expect(delivery.props.hasRegisteredAddress).toBe(false);
      expect(delivery.props.registeredAddress).toEqual(EMPTY_ADDRESS);
      expect(delivery.props.useRegisteredAddress).toBe(false);
      expect(delivery.props.customAddress).toEqual(EMPTY_ADDRESS);
    });
  });

  describe('replace failure after locking', () => {
    it('tells the user the card is locked when replace fails for a lost card', async () => {
      mockCardReplace.mockResolvedValueOnce(null);

      const { getByText } = await render(
        <ContextForScreen>
          <ReplaceCardScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      await act(async () => {
        await fireEvent.press(getByText('Lost card'));
      });
      await act(async () => {
        await fireEvent.press(getByText('Continue'));
      });
      await act(async () => {
        await fireEvent.press(getByText('Standard delivery'));
      });
      await act(async () => {
        await fireEvent.press(getByText('Continue'));
      });
      await act(async () => {
        await fireEvent.press(getByText('Submit request'));
      });

      expect(toastShow).toHaveBeenCalledTimes(1);
      expect(toastShow).toHaveBeenCalledWith(
        expect.objectContaining({
          message:
            'Your card was locked but the replacement failed. Please contact support for assistance.',
        }),
      );
      expect(mockReplace).not.toHaveBeenCalled();
    });

    it('does not show the locked-card toast when replace fails for a damaged card', async () => {
      mockCardReplace.mockResolvedValueOnce(null);

      const { getByText } = await render(
        <ContextForScreen>
          <ReplaceCardScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      await act(async () => {
        await fireEvent.press(getByText('Damaged card'));
      });
      await act(async () => {
        await fireEvent.press(getByText('Continue'));
      });
      await act(async () => {
        await fireEvent.press(getByText('Standard delivery'));
      });
      await act(async () => {
        await fireEvent.press(getByText('Continue'));
      });
      await act(async () => {
        await fireEvent.press(getByText('Submit request'));
      });

      expect(toastShow).not.toHaveBeenCalled();
    });
  });
});
