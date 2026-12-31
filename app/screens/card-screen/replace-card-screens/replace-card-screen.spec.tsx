import { loadLocale } from '@app/i18n/i18n-util.sync';
import { forgetUnpaidReplacement } from '@app/screens/card-screen/replace-card-screens/hooks/use-pay-replacement';
import {
  forgetFlowLock,
  PREVIOUS_DECISION_WAIT_MS,
} from '@app/screens/card-screen/replace-card-screens/hooks/use-replace-card-flow';
import { ReplaceCardScreen } from '@app/screens/card-screen/replace-card-screens/replace-card-screen';
import { CARD } from '@app/types/amounts';
import { toastShow } from '@app/utils/toast';
import { it } from '@jest/globals';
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
  ...jest.requireActual('@app/screens/card-screen/utils'),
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

/** The device is in the US unless a test says otherwise, so the draft address starts
 *  there. */
const mockDeviceCountry = jest.fn(() => 'US');

jest.mock('@app/hooks/use-device-location', () => ({
  __esModule: true,
  default: () => ({ countryCode: mockDeviceCountry() }),
}));

const mockCardReplace = jest.fn();
const mockPayReplacement = jest.fn();
const mockLockCard = jest.fn();
const mockHookLoading = { replace: false, lock: false };
const mockUnlockCard = jest.fn();
/** The reader the screen hands the lock hook, to read a lost answer back. */
let mockLockCardReader: (cardId: string) => Promise<string | undefined> = async () => undefined;

const PHYSICAL_CARD = { id: 'card-123', cardType: 'PHYSICAL' };

/** The card's status as blink-card has it: the lock and the unlock change it, and the
 *  screen reads it from the cache and fresh from blink-card. */
let mockCardStatus = 'ACTIVE';
let mockFreshCardStatus: string | null = null;
const mockRefetchCards = jest.fn();
const VIRTUAL_CARD = { id: 'card-123', cardType: 'VIRTUAL' };
const mockUseCardData = jest.fn();

jest.mock('@app/hooks/use-card-data', () => ({
  useCardData: () => mockUseCardData(),
}));

/** The Card Balance in sats, unknown while undefined. At the mocked price a cent is 10
 *  sats, so the $100 fee is 100,000 sats. */
let mockAvailableSats: number | undefined = 500_000;
const mockRefetchBalance = jest.fn();

jest.mock('@app/hooks/use-card-balance', () => ({
  useCardBalance: () => ({
    availableSats: mockAvailableSats,
    refetch: mockRefetchBalance,
  }),
}));

jest.mock('@app/hooks/use-price-conversion', () => ({
  usePriceConversion: () => ({
    convertMoneyAmount: (moneyAmount: { amount: number }, currency: string) => ({
      amount: moneyAmount.amount * 10,
      currency,
    }),
  }),
}));

const ADDRESS_ON_FILE = {
  firstName: 'Satoshi',
  lastName: 'Nakamoto',
  line1: '123 Main Street',
  line2: 'Apt 4B',
  city: 'New York',
  region: 'NY',
  postalCode: '10001',
  countryCode: 'US',
};

const PHONE = '+15555550100';
const mockUseShippingAddressData = jest.fn();

jest.mock('@app/screens/card-screen/card-shipping-address-screen/hooks', () => ({
  useShippingAddressData: () => mockUseShippingAddressData(),
}));

const mockUseReplaceCardFlow = jest.fn();

jest.mock('@app/screens/card-screen/replace-card-screens/hooks', () => ({
  ...jest.requireActual('@app/screens/card-screen/replace-card-screens/hooks'),
  useReplaceCard: () => ({ replaceCard: mockCardReplace, loading: mockHookLoading.replace }),
  usePayReplacement: () => ({ payReplacement: mockPayReplacement, loading: false }),
  useLockCard: (reader: typeof mockLockCardReader) => {
    mockLockCardReader = reader;
    return {
      lockCard: mockLockCard,
      unlockCard: mockUnlockCard,
      loading: mockHookLoading.lock,
    };
  },
  useReplaceCardFlow: (...args: unknown[]) => mockUseReplaceCardFlow(...args),
}));

const { useReplaceCardFlow: actualUseReplaceCardFlow } = jest.requireActual(
  '@app/screens/card-screen/replace-card-screens/hooks',
);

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

let mockRouteCardId = 'card-123';
const mockNavigate = jest.fn();
const mockReplace = jest.fn();
const mockAddListener = jest.fn().mockReturnValue(jest.fn());
/** Whether the replacement is the screen in front. */
let mockIsFocused = true;

jest.mock('@react-navigation/native', () => {
  const actualNav = jest.requireActual('@react-navigation/native');
  return {
    ...actualNav,
    useNavigation: () => ({
      navigate: mockNavigate,
      replace: mockReplace,
      addListener: mockAddListener,
      isFocused: () => mockIsFocused,
    }),
    useRoute: () => ({ params: { cardId: mockRouteCardId } }),
  };
});

type Rendered = Awaited<ReturnType<typeof render>>;

const REQUESTED = { outcome: 'requested', replacementId: 'r-1' };
const FAILED = { outcome: 'failed' };
const ALREADY_REQUESTED = { outcome: 'alreadyRequested' };
const UNKNOWN = { outcome: 'unknown' };

/** The address a member types on the delivery step, with an accent Rain does not take.
 *  One field at a time, as the form spreads the address it last rendered. */
const fillAddress = async ({ getByLabelText }: Rendered) => {
  const fields: [string, string][] = [
    ['Address line 1', '12 Rue Hélène'],
    ['City', 'New York'],
    ['ZIP code', '10001'],
  ];
  for (const [label, text] of fields) {
    await act(async () => {
      await fireEvent.changeText(getByLabelText(label), text);
    });
  }
};

/** The defaults every test starts from. */
const resetMocks = () => {
  loadLocale('en');
  jest.clearAllMocks();
  mockDeviceCountry.mockReturnValue('US');
  mockAddListener.mockReturnValue(jest.fn());
  mockIsFocused = true;
  mockHookLoading.replace = false;
  mockHookLoading.lock = false;
  mockCardReplace.mockResolvedValue(REQUESTED);
  mockPayReplacement.mockResolvedValue('paid');
  mockAvailableSats = 500_000;
  mockRefetchBalance.mockResolvedValue(undefined);
  mockRouteCardId = 'card-123';
  /** What the flow knows of its lock and its unpaid request outlives a screen, so each
   *  test starts clean. */
  forgetFlowLock(mockRouteCardId);
  forgetUnpaidReplacement(mockRouteCardId);
  mockCardStatus = 'ACTIVE';
  mockFreshCardStatus = null;
  mockLockCard.mockImplementation(async () => {
    mockCardStatus = 'LOCKED';
    return 'done';
  });
  mockUnlockCard.mockImplementation(async () => {
    mockCardStatus = 'ACTIVE';
    return 'done';
  });
  /** As Apollo does, a fresh read also writes what it reads into the cache. */
  mockRefetchCards.mockImplementation(async () => {
    mockCardStatus = mockFreshCardStatus ?? mockCardStatus;
    return {
      data: {
        me: {
          defaultAccount: { cards: [{ id: mockRouteCardId, status: mockCardStatus }] },
        },
      },
    };
  });
  mockUseReplaceCardFlow.mockImplementation(actualUseReplaceCardFlow);
  mockUseCardData.mockImplementation(() => {
    const card = { ...PHYSICAL_CARD, status: mockCardStatus };
    return { card, cards: [card], loading: false, refetch: mockRefetchCards };
  });
  mockUseShippingAddressData.mockReturnValue({
    initialAddress: ADDRESS_ON_FILE,
    kycAddress: null,
    phone: PHONE,
    loading: false,
  });
};

describe('ReplaceCardScreen', () => {
  beforeEach(resetMocks);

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
      mockLockCard.mockResolvedValueOnce('failed');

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

      expect(getByText('Snail mail delivery')).toBeTruthy();
      expect(getByText('Courier delivery')).toBeTruthy();
    });

    /** A new address, never the one on file, under the tip (D42, D123). */
    it('shows the privacy tip and an empty address form', async () => {
      const { getByText, queryByText } = await render(
        <ContextForScreen>
          <ReplaceCardScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      await advanceToStep2(getByText);

      expect(getByText('Privacy tip')).toBeTruthy();
      expect(getByText('Address line 1')).toBeTruthy();
      expect(queryByText('123 Main Street')).toBeNull();
    });

    /** blink-card refuses an incomplete address, so the step waits for a complete one. */
    it('holds Continue until the address is complete', async () => {
      const rendered = await render(
        <ContextForScreen>
          <ReplaceCardScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      await advanceToStep2(rendered.getByText);

      await act(async () => {
        await fireEvent.press(rendered.getByText('Continue'));
      });
      expect(rendered.queryByText('Confirm replacement')).toBeNull();

      await fillAddress(rendered);
      await act(async () => {
        await fireEvent.press(rendered.getByText('Continue'));
      });
      expect(rendered.getByText('Confirm replacement')).toBeTruthy();
    });
  });

  describe('step 3 - confirm', () => {
    const advanceToStep3 = async (rendered: Rendered, reason = 'Damaged card') => {
      await act(async () => {
        await fireEvent.press(rendered.getByText(reason));
      });

      await act(async () => {
        await fireEvent.press(rendered.getByText('Continue'));
      });

      await fillAddress(rendered);

      await act(async () => {
        await fireEvent.press(rendered.getByText('Continue'));
      });
    };

    const renderAtConfirm = async (reason?: string) => {
      const rendered = await render(
        <ContextForScreen>
          <ReplaceCardScreen />
        </ContextForScreen>,
      );
      await flushEffects();
      await advanceToStep3(rendered, reason);
      return rendered;
    };

    it('displays confirm content after completing flow', async () => {
      const { getByText } = await renderAtConfirm();

      expect(getByText('Confirm replacement')).toBeTruthy();
      expect(getByText('Request summary')).toBeTruthy();
    });

    it('shows the address as it is sent, without the accent', async () => {
      const { getByText, queryByText } = await renderAtConfirm();

      expect(getByText('Shipping address')).toBeTruthy();
      expect(getByText('12 Rue Helene')).toBeTruthy();
      expect(queryByText('Satoshi Nakamoto')).toBeNull();
    });

    it("sends the reason, the romanized address and the account's phone", async () => {
      const { getByText } = await renderAtConfirm();

      await act(async () => {
        await fireEvent.press(getByText('Pay $100.00'));
      });

      expect(mockCardReplace).toHaveBeenCalledWith(
        {
          cardId: 'card-123',
          issue: 'damaged',
          shippingAddress: {
            line1: '12 Rue Helene',
            line2: '',
            city: 'New York',
            region: 'NY',
            postalCode: '10001',
            countryCode: 'US',
            phoneNumber: '+15555550100',
          },
        },
        expect.any(Function),
      );
    });

    /** The new card does not exist yet: blink-card keeps the request and creates it
     *  later, so there is no card to show or add to a wallet. */
    it('confirms the request without a card or a wallet', async () => {
      const { getByText } = await renderAtConfirm();

      await act(async () => {
        await fireEvent.press(getByText('Pay $100.00'));
      });

      expect(mockReplace).toHaveBeenCalledWith('cardStatusScreen', {
        title: 'Your new card is on the way!',
        subtitle: 'Order for delivery of your Blink Card has been submitted.',
        buttonLabel: 'Back to dashboard',
        navigateTo: 'cardDashboardScreen',
        iconName: 'delivery',
        iconColor: expect.any(String),
        showCard: false,
        showAddToWallet: false,
      });
    });

    it('stays on screen when replace fails', async () => {
      mockCardReplace.mockResolvedValueOnce(FAILED);

      const { getByText } = await renderAtConfirm();

      await act(async () => {
        await fireEvent.press(getByText('Pay $100.00'));
      });

      expect(mockReplace).not.toHaveBeenCalled();
      expect(toastShow).not.toHaveBeenCalled();
    });

    it("says the card stays locked when a lost card's request fails", async () => {
      mockCardReplace.mockResolvedValueOnce(FAILED);

      const { getByText } = await renderAtConfirm('Lost card');

      await act(async () => {
        await fireEvent.press(getByText('Pay $100.00'));
      });

      expect(mockReplace).not.toHaveBeenCalled();
      expect(toastShow).toHaveBeenCalledWith(
        expect.objectContaining({
          message:
            'Your card was locked but the replacement failed. Please contact support for assistance.',
        }),
      );
    });

    /** The open request stands, so the card is being replaced: no failure to report. */
    it('stays on screen without the locked warning when a request is already open', async () => {
      mockCardReplace.mockResolvedValueOnce(ALREADY_REQUESTED);

      const { getByText } = await renderAtConfirm('Stolen card');

      await act(async () => {
        await fireEvent.press(getByText('Pay $100.00'));
      });

      expect(mockReplace).not.toHaveBeenCalled();
      expect(toastShow).not.toHaveBeenCalled();
    });
  });

  describe('virtual card flow', () => {
    beforeEach(() => {
      mockUseCardData.mockReturnValue({
        card: VIRTUAL_CARD,
        cards: [VIRTUAL_CARD],
        loading: false,
      });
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

    it('sends the request without an address, since there is nothing to ship', async () => {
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
        await fireEvent.press(getByText('Submit request'));
      });

      expect(mockCardReplace).toHaveBeenCalledWith(
        {
          cardId: 'card-123',
          issue: 'damaged',
          shippingAddress: undefined,
        },
        expect.any(Function),
      );
    });
  });
});

/** The address typed one field at a time, as the form spreads the address it last rendered. */
const typeAddress = async (
  { getByLabelText }: Rendered,
  { line1, postalCode }: { line1: string; postalCode: string },
) => {
  const fields: [string, string][] = [
    ['Address line 1', line1],
    ['City', 'New York'],
    ['ZIP code', postalCode],
  ];
  for (const [label, text] of fields) {
    await act(async () => {
      await fireEvent.changeText(getByLabelText(label), text);
    });
  }
};

const pressText = async ({ getByText }: Rendered, label: string) => {
  await act(async () => {
    await fireEvent.press(getByText(label));
  });
};

const renderReplaceScreen = async () => {
  const rendered = await render(
    <ContextForScreen>
      <ReplaceCardScreen />
    </ContextForScreen>,
  );
  await flushEffects();
  return rendered;
};

/** The flow already on Confirm with Damaged picked, whatever the screen allows. */
const flowOnConfirmForDamaged = (...args: unknown[]) => {
  const flow = actualUseReplaceCardFlow(...args);
  return {
    ...flow,
    currentStep: 'Confirm',
    state: { ...flow.state, selectedIssue: 'damaged' },
  };
};

/** The layout's button handler called past its disabled state, to prove the submit
 *  checks on its own. */
const forceSubmit = async () => {
  await act(async () => {
    await steppedCardLayout().props.onButtonPress();
  });
};

/** Another screen opened over the replacement, which stays mounted beneath. */
const leaveForAnotherScreen = async () => {
  const listeners = mockAddListener.mock.calls.filter(([event]) => event === 'blur');
  const [, onBlur] = listeners[listeners.length - 1];
  mockIsFocused = false;
  await act(async () => {
    onBlur();
  });
};

/** The screen opened over the replacement is closed, so it's in front again. */
const comeBackFromAnotherScreen = async () => {
  const listeners = mockAddListener.mock.calls.filter(([event]) => event === 'focus');
  const [, onFocus] = listeners[listeners.length - 1];
  mockIsFocused = true;
  await act(async () => {
    onFocus();
  });
};

/** The back gesture or button, which the flow turns into the previous step. */
const goBack = async () => {
  const listeners = mockAddListener.mock.calls.filter(([event]) => event === 'beforeRemove');
  const [, onBeforeRemove] = listeners[listeners.length - 1];
  await act(async () => {
    onBeforeRemove({ preventDefault: jest.fn(), data: { action: { type: 'GO_BACK' } } });
  });
};

/** The flow on Confirm with damaged picked while its own lock still holds, and the KYC
 *  address chosen. */
const flowOnConfirmForDamagedWhileLocked = (...args: unknown[]) => {
  const flow = flowOnConfirmForDamaged(...args);
  return {
    ...flow,
    state: { ...flow.state, isLockedByFlow: true, useKycAddress: true },
    readFlowLock: () => ({ isLocked: true, isUnconfirmed: false }),
  };
};

/** From the first step to Submit, with the address typed. */
const submitFromDelivery = async (rendered: Rendered) => {
  await typeAddress(rendered, { line1: '12 Rue Hélène', postalCode: '10001' });
  await pressText(rendered, 'Continue');
  await pressText(rendered, 'Pay $100.00');
};

const ROMANIZED_ADDRESS = {
  line1: '12 Rue Helene',
  line2: '',
  city: 'New York',
  region: 'NY',
  postalCode: '10001',
  countryCode: 'US',
};

/** Every input the request carries, swept one case at a time. */
describe('ReplaceCardScreen request inputs', () => {
  beforeEach(resetMocks);

  afterEach(async () => {
    jest.restoreAllMocks();
    await flushEffects();
  });

  it('follows a card type that arrives after the first render', async () => {
    mockUseCardData
      .mockReturnValueOnce({ card: undefined, cards: undefined, loading: true })
      .mockReturnValue({ card: VIRTUAL_CARD, cards: [VIRTUAL_CARD], loading: false });

    const rendered = await render(
      <ContextForScreen>
        <ReplaceCardScreen />
      </ContextForScreen>,
    );
    await rendered.rerender(
      <ContextForScreen>
        <ReplaceCardScreen />
      </ContextForScreen>,
    );
    await flushEffects();

    await pressText(rendered, 'Damaged card');
    await pressText(rendered, 'Continue');
    await pressText(rendered, 'Submit request');

    expect(rendered.queryByText('Courier delivery')).toBeNull();
    expect(mockCardReplace).toHaveBeenCalledWith(
      {
        cardId: 'card-123',
        issue: 'damaged',
        shippingAddress: undefined,
      },
      expect.any(Function),
    );
  });

  it("reads the type of the card being replaced, not the account's first card", async () => {
    const virtualCard = { id: 'card-999', cardType: 'VIRTUAL' };
    mockUseCardData.mockReturnValue({
      card: virtualCard,
      cards: [virtualCard, PHYSICAL_CARD],
      loading: false,
    });

    const rendered = await renderReplaceScreen();
    await pressText(rendered, 'Damaged card');
    await pressText(rendered, 'Continue');

    expect(rendered.getByText('Courier delivery')).toBeTruthy();
  });

  it.each([
    { name: 'a PO box', line1: 'PO Box 123', postalCode: '10001' },
    { name: 'an invalid ZIP', line1: '12 Main Street', postalCode: 'ABCDE' },
  ])('keeps Continue off for $name', async ({ line1, postalCode }) => {
    const rendered = await renderReplaceScreen();
    await pressText(rendered, 'Damaged card');
    await pressText(rendered, 'Continue');
    await typeAddress(rendered, { line1, postalCode });
    await pressText(rendered, 'Continue');

    expect(rendered.queryByText('Confirm replacement')).toBeNull();
  });

  /** blink-card refuses a physical shipment without a street, a city, a region and a
   *  postal code, even where the country's format leaves one out. */
  it.each([
    { countryCode: 'SV', missing: 'Postal code', value: '1101' },
    { countryCode: 'JP', missing: 'City', value: 'Shibuya' },
    { countryCode: 'GB', missing: 'Region', value: 'England' },
  ])(
    'holds Continue in $countryCode until the $missing is typed',
    async ({ countryCode, missing, value }) => {
      mockDeviceCountry.mockReturnValue(countryCode);
      const address: Record<string, Record<string, string>> = {
        SV: { City: 'San Salvador', Region: 'San Salvador' },
        JP: { Region: 'Tokyo', 'Postal code': '150-0002' },
        GB: { City: 'London', 'Postal code': 'SW1A 1AA' },
      };
      const rendered = await renderReplaceScreen();
      await pressText(rendered, 'Damaged card');
      await pressText(rendered, 'Continue');
      const typed = { 'Address line 1': '12 Main Street', ...address[countryCode] };
      for (const [label, text] of Object.entries(typed)) {
        await act(async () => {
          await fireEvent.changeText(rendered.getByLabelText(label), text);
        });
      }

      await pressText(rendered, 'Continue');
      expect(rendered.queryByText('Confirm replacement')).toBeNull();

      await act(async () => {
        await fireEvent.changeText(rendered.getByLabelText(missing), value);
      });
      await pressText(rendered, 'Continue');
      expect(rendered.getByText('Confirm replacement')).toBeTruthy();
    },
  );

  it('sends nothing for an address not yet typed, even when Submit is pressed', async () => {
    mockUseReplaceCardFlow.mockImplementation(flowOnConfirmForDamaged);
    await renderReplaceScreen();
    await forceSubmit();

    expect(mockCardReplace).not.toHaveBeenCalled();
  });

  it('requests nothing while no issue is picked', async () => {
    mockUseReplaceCardFlow.mockImplementation((...args: unknown[]) => ({
      ...actualUseReplaceCardFlow(...args),
      currentStep: 'Confirm',
    }));
    await renderReplaceScreen();
    await forceSubmit();

    expect(mockCardReplace).not.toHaveBeenCalled();
  });

  /** blink-card takes the phone Rain keeps for the cardholder when the account has none. */
  it('sends the address without a phone when the account has none', async () => {
    mockUseShippingAddressData.mockReturnValue({
      initialAddress: ADDRESS_ON_FILE,
      kycAddress: null,
      phone: '',
      loading: false,
    });

    const rendered = await renderReplaceScreen();
    await pressText(rendered, 'Damaged card');
    await pressText(rendered, 'Continue');
    await typeAddress(rendered, { line1: '12 Rue Hélène', postalCode: '10001' });
    await pressText(rendered, 'Continue');
    await pressText(rendered, 'Pay $100.00');

    expect(mockCardReplace).toHaveBeenCalledWith(
      expect.objectContaining({ shippingAddress: ROMANIZED_ADDRESS }),
      expect.any(Function),
    );
  });

  it.each([
    { label: 'Lost card', issue: 'lost', locks: true },
    { label: 'Stolen card', issue: 'stolen', locks: true },
    { label: 'Damaged card', issue: 'damaged', locks: false },
  ])('requests $label by courier with the typed address', async ({ label, issue, locks }) => {
    const rendered = await renderReplaceScreen();
    await pressText(rendered, label);
    await pressText(rendered, 'Continue');
    await typeAddress(rendered, { line1: '12 Rue Hélène', postalCode: '10001' });
    await pressText(rendered, 'Continue');
    await pressText(rendered, 'Pay $100.00');

    expect(mockLockCard).toHaveBeenCalledTimes(locks ? 1 : 0);
    expect(mockCardReplace).toHaveBeenCalledWith(
      {
        cardId: 'card-123',
        issue,
        shippingAddress: { ...ROMANIZED_ADDRESS, phoneNumber: PHONE },
      },
      expect.any(Function),
    );
  });

  /** The damaged reason keeps the card working until the new one arrives, so going back
   *  from lost to damaged unlocks what the flow locked. */
  it('unlocks the card and asks for a damaged one when the member goes back from lost', async () => {
    const rendered = await renderReplaceScreen();
    await pressText(rendered, 'Lost card');
    await pressText(rendered, 'Continue');
    await goBack();
    await pressText(rendered, 'Damaged card');
    await pressText(rendered, 'Continue');
    await submitFromDelivery(rendered);

    expect(mockLockCard).toHaveBeenCalledTimes(1);
    expect(mockUnlockCard).toHaveBeenCalledTimes(1);
    expect(mockUnlockCard).toHaveBeenCalledWith('card-123');
    expect(mockCardReplace).toHaveBeenCalledWith(
      expect.objectContaining({ issue: 'damaged' }),
      expect.any(Function),
    );
  });

  it("doesn't say the card stays locked once going back to damaged unlocked it", async () => {
    mockCardReplace.mockResolvedValueOnce(FAILED);

    const rendered = await renderReplaceScreen();
    await pressText(rendered, 'Lost card');
    await pressText(rendered, 'Continue');
    await goBack();
    await pressText(rendered, 'Damaged card');
    await pressText(rendered, 'Continue');
    await submitFromDelivery(rendered);

    expect(mockCardReplace).toHaveBeenCalled();
    expect(toastShow).not.toHaveBeenCalled();
  });

  it('stays on the first step, still locked, when the unlock fails', async () => {
    mockUnlockCard.mockResolvedValueOnce('failed');

    const rendered = await renderReplaceScreen();
    await pressText(rendered, 'Lost card');
    await pressText(rendered, 'Continue');
    await goBack();
    await pressText(rendered, 'Damaged card');
    await pressText(rendered, 'Continue');

    expect(rendered.getByText('Report card Issue')).toBeTruthy();
    expect(rendered.queryByText('Delivery options')).toBeNull();
  });

  it('locks once when the member goes back from lost to stolen', async () => {
    const rendered = await renderReplaceScreen();
    await pressText(rendered, 'Lost card');
    await pressText(rendered, 'Continue');
    await goBack();
    await pressText(rendered, 'Stolen card');
    await pressText(rendered, 'Continue');
    await submitFromDelivery(rendered);

    expect(mockLockCard).toHaveBeenCalledTimes(1);
    expect(mockUnlockCard).not.toHaveBeenCalled();
    expect(mockCardReplace).toHaveBeenCalledWith(
      expect.objectContaining({ issue: 'stolen' }),
      expect.any(Function),
    );
  });

  /** The member's own freeze isn't the flow's to undo. */
  it('neither locks again nor unlocks a card the member froze before', async () => {
    mockRouteCardId = 'card-frozen';
    mockCardStatus = 'LOCKED';

    const rendered = await renderReplaceScreen();
    await pressText(rendered, 'Lost card');
    await pressText(rendered, 'Continue');
    await goBack();
    await pressText(rendered, 'Damaged card');
    await pressText(rendered, 'Continue');

    expect(mockLockCard).not.toHaveBeenCalled();
    expect(mockUnlockCard).not.toHaveBeenCalled();
    expect(rendered.getByText('Delivery options')).toBeTruthy();
  });

  it("says the card stays locked when the request fails while the flow's lock holds", async () => {
    mockCardStatus = 'LOCKED';
    mockUseReplaceCardFlow.mockImplementation(flowOnConfirmForDamagedWhileLocked);
    mockUseShippingAddressData.mockReturnValue({
      initialAddress: ADDRESS_ON_FILE,
      kycAddress: ADDRESS_ON_FILE,
      phone: PHONE,
      loading: false,
    });
    mockCardReplace.mockResolvedValueOnce(FAILED);
    await renderReplaceScreen();
    await forceSubmit();

    expect(mockCardReplace).toHaveBeenCalled();
    expect(toastShow).toHaveBeenCalledWith(
      expect.objectContaining({
        message:
          'Your card was locked but the replacement failed. Please contact support for assistance.',
      }),
    );
  });

  /** The reasons are off while the card is locked or unlocked, and what was done
   *  decides the reason. */
  it('asks for the lost card it locked when damaged is tapped while the lock is on its way', async () => {
    let finishLock: () => void = () => {};
    mockLockCard.mockImplementationOnce(
      () =>
        new Promise<string>((resolve) => {
          finishLock = () => {
            mockCardStatus = 'LOCKED';
            resolve('done');
          };
        }),
    );

    const rendered = await renderReplaceScreen();
    await pressText(rendered, 'Lost card');
    await pressText(rendered, 'Continue');
    await pressText(rendered, 'Damaged card');
    await act(async () => finishLock());
    await submitFromDelivery(rendered);

    expect(mockCardReplace).toHaveBeenCalledWith(
      expect.objectContaining({ issue: 'lost' }),
      expect.any(Function),
    );
  });

  it('asks for the damaged card it unlocked when lost is tapped while the unlock is on its way', async () => {
    let finishUnlock: () => void = () => {};
    mockUnlockCard.mockImplementationOnce(
      () =>
        new Promise<string>((resolve) => {
          finishUnlock = () => {
            mockCardStatus = 'ACTIVE';
            resolve('done');
          };
        }),
    );

    const rendered = await renderReplaceScreen();
    await pressText(rendered, 'Lost card');
    await pressText(rendered, 'Continue');
    await goBack();
    await pressText(rendered, 'Damaged card');
    await pressText(rendered, 'Continue');
    await pressText(rendered, 'Lost card');
    await act(async () => finishUnlock());
    await submitFromDelivery(rendered);

    expect(mockLockCard).toHaveBeenCalledTimes(1);
    expect(mockCardReplace).toHaveBeenCalledWith(
      expect.objectContaining({ issue: 'damaged' }),
      expect.any(Function),
    );
  });

  /** A freeze made on another device after the screen loaded is read fresh before the
   *  lock, so the flow never takes it for its own. */
  it('leaves a card frozen elsewhere since the screen opened as the member left it', async () => {
    mockFreshCardStatus = 'LOCKED';

    const rendered = await renderReplaceScreen();
    await pressText(rendered, 'Lost card');
    await pressText(rendered, 'Continue');
    mockCardStatus = 'LOCKED';
    await goBack();
    await pressText(rendered, 'Damaged card');
    await pressText(rendered, 'Continue');

    expect(mockLockCard).not.toHaveBeenCalled();
    expect(mockUnlockCard).not.toHaveBeenCalled();
    expect(rendered.getByText('Delivery options')).toBeTruthy();
  });

  /** A card not activated yet isn't locked, so the flow never turns it on. */
  it("doesn't lock a card not activated yet", async () => {
    mockCardStatus = 'NOT_ACTIVATED';

    const rendered = await renderReplaceScreen();
    await pressText(rendered, 'Lost card');
    await pressText(rendered, 'Continue');

    expect(mockLockCard).not.toHaveBeenCalled();
    expect(rendered.getByText('Delivery options')).toBeTruthy();
  });

  /** The lock hook reads a lost answer back with the status blink-card has now. */
  it("hands the lock hook a reader of the card's fresh status", async () => {
    mockFreshCardStatus = 'LOCKED';

    await renderReplaceScreen();

    await expect(mockLockCardReader('card-123')).resolves.toBe('LOCKED');
  });

  it("reads no status when blink-card can't be reached", async () => {
    mockRefetchCards.mockRejectedValue(new Error('Network error'));

    await renderReplaceScreen();

    await expect(mockLockCardReader('card-123')).resolves.toBeUndefined();
  });

  /** A lost card whose status can't be read at all is still locked, never left usable. */
  it("locks a card whose status can't be read", async () => {
    mockUseCardData.mockImplementation(() => ({
      card: undefined,
      cards: undefined,
      loading: false,
      refetch: mockRefetchCards,
    }));
    mockRefetchCards.mockRejectedValue(new Error('Network error'));

    const rendered = await renderReplaceScreen();
    await pressText(rendered, 'Lost card');
    await pressText(rendered, 'Continue');

    expect(mockLockCard).toHaveBeenCalledWith('card-123');
  });

  /** A lock whose answer was lost and that couldn't be read back is found on the next try,
   *  and kept as the flow's, so damaged can still undo it. */
  it("takes a lock it couldn't confirm as its own once the card reads locked", async () => {
    mockLockCard.mockImplementationOnce(async () => {
      mockFreshCardStatus = 'LOCKED';
      return 'unconfirmed';
    });

    const rendered = await renderReplaceScreen();
    await pressText(rendered, 'Lost card');
    await pressText(rendered, 'Continue');
    expect(rendered.queryByText('Delivery options')).toBeNull();

    await pressText(rendered, 'Continue');
    expect(rendered.getByText('Delivery options')).toBeTruthy();
    expect(mockLockCard).toHaveBeenCalledTimes(1);

    await goBack();
    await pressText(rendered, 'Damaged card');
    await pressText(rendered, 'Continue');
    expect(mockUnlockCard).toHaveBeenCalledTimes(1);
  });

  /** The flow's lock counts only while the card reads locked: one unlocked since, here
   *  or elsewhere, has no lock of the flow's left to undo. */
  it("doesn't unlock a card that reads unlocked although the flow locked it earlier", async () => {
    mockRouteCardId = 'card-unlocked-elsewhere';
    const first = await renderReplaceScreen();
    await pressText(first, 'Lost card');
    await pressText(first, 'Continue');
    await first.unmount();

    mockCardStatus = 'ACTIVE';
    const second = await renderReplaceScreen();
    await pressText(second, 'Damaged card');
    await pressText(second, 'Continue');

    expect(mockUnlockCard).not.toHaveBeenCalled();
    expect(second.getByText('Delivery options')).toBeTruthy();
  });

  /** After a lock it couldn't confirm, the next try reads the card first, whatever reason
   *  it's for: a lock that landed is the flow's, so damaged undoes it. */
  it("unlocks a lock it couldn't confirm when the member then picks damaged", async () => {
    mockLockCard.mockImplementationOnce(async () => {
      mockFreshCardStatus = 'LOCKED';
      return 'unconfirmed';
    });

    const rendered = await renderReplaceScreen();
    await pressText(rendered, 'Lost card');
    await pressText(rendered, 'Continue');
    await pressText(rendered, 'Damaged card');
    await pressText(rendered, 'Continue');
    await submitFromDelivery(rendered);

    expect(mockUnlockCard).toHaveBeenCalledTimes(1);
    expect(mockCardReplace).toHaveBeenCalledWith(
      expect.objectContaining({ issue: 'damaged' }),
      expect.any(Function),
    );
  });

  /** An unlock it couldn't confirm that landed leaves no lock of the flow's, so lost locks
   *  the card again. */
  it("locks again after an unlock it couldn't confirm when the member picks lost", async () => {
    mockUnlockCard.mockImplementationOnce(async () => {
      mockFreshCardStatus = 'ACTIVE';
      return 'unconfirmed';
    });

    const rendered = await renderReplaceScreen();
    await pressText(rendered, 'Lost card');
    await pressText(rendered, 'Continue');
    await goBack();
    await pressText(rendered, 'Damaged card');
    await pressText(rendered, 'Continue');
    await pressText(rendered, 'Lost card');
    const readsBefore = mockRefetchCards.mock.calls.length;
    await pressText(rendered, 'Continue');

    expect(mockRefetchCards.mock.calls.length - readsBefore).toBe(1);
    expect(mockLockCard).toHaveBeenCalledTimes(2);
    expect(rendered.getByText('Delivery options')).toBeTruthy();
  });

  it("stays on the first step while a change it couldn't confirm still can't be read", async () => {
    mockRouteCardId = 'card-unconfirmed-unread';
    mockLockCard.mockImplementationOnce(async () => 'unconfirmed');

    const rendered = await renderReplaceScreen();
    await pressText(rendered, 'Lost card');
    await pressText(rendered, 'Continue');
    mockRefetchCards.mockRejectedValue(new Error('Network error'));
    await pressText(rendered, 'Damaged card');
    await pressText(rendered, 'Continue');

    expect(mockUnlockCard).not.toHaveBeenCalled();
    expect(rendered.getByText('Report card Issue')).toBeTruthy();
    expect(toastShow).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'Could not update card status' }),
    );
  });
});

/** The flow's lock outlives the screen: leaving and coming back, a lock or unlock still on
 *  its way, a change it couldn't confirm, and taps while it's busy. */
describe('ReplaceCardScreen lock across visits', () => {
  beforeEach(resetMocks);

  afterEach(async () => {
    jest.restoreAllMocks();
    await flushEffects();
  });

  /** The cards are fetched fresh when the screen opens: while they load, the flow's lock
   *  from an earlier visit is kept, not taken for gone. */
  it('keeps its lock from an earlier visit while the cards load again', async () => {
    mockRouteCardId = 'card-loading';
    const first = await renderReplaceScreen();
    await pressText(first, 'Lost card');
    await pressText(first, 'Continue');
    await first.unmount();

    let isLoading = true;
    mockUseCardData.mockImplementation(() => {
      if (isLoading)
        return {
          card: undefined,
          cards: undefined,
          loading: true,
          refetch: mockRefetchCards,
        };
      const card = { ...PHYSICAL_CARD, status: mockCardStatus };
      return { card, cards: [card], loading: false, refetch: mockRefetchCards };
    });
    const second = await renderReplaceScreen();
    isLoading = false;
    await second.rerender(
      <ContextForScreen>
        <ReplaceCardScreen />
      </ContextForScreen>,
    );
    await flushEffects();
    await pressText(second, 'Damaged card');
    await pressText(second, 'Continue');

    expect(mockUnlockCard).toHaveBeenCalledWith('card-loading');
  });

  /** A lock of the flow's on a card unlocked since is gone: lost locks it again. */
  it('locks again a card unlocked since its earlier lock', async () => {
    mockRouteCardId = 'card-relocked';
    const first = await renderReplaceScreen();
    await pressText(first, 'Lost card');
    await pressText(first, 'Continue');
    await first.unmount();

    mockCardStatus = 'ACTIVE';
    const second = await renderReplaceScreen();
    await pressText(second, 'Lost card');
    await pressText(second, 'Continue');

    expect(mockLockCard).toHaveBeenCalledTimes(2);
  });

  /** The member unfroze the card on another device while this screen still shows it
   *  locked by the flow. */
  it("reads the card before stolen goes on under the flow's earlier lock, and locks it again", async () => {
    mockRouteCardId = 'card-unfrozen-elsewhere';
    const screen = await renderReplaceScreen();
    await pressText(screen, 'Lost card');
    await pressText(screen, 'Continue');
    await goBack();

    mockFreshCardStatus = 'ACTIVE';
    await pressText(screen, 'Stolen card');
    await pressText(screen, 'Continue');

    expect(mockRefetchCards).toHaveBeenCalled();
    expect(mockLockCard).toHaveBeenCalledTimes(2);
    expect(mockCardStatus).toBe('LOCKED');
    expect(screen.getByText('Delivery options')).toBeTruthy();
  });

  /** What the screen read before may be out of date: only a lock blink-card answers makes
   *  a lost card safe to go on with. */
  it("stays on the step and asks to try again when the card can't be read and only the screen's earlier read says it's locked", async () => {
    mockRouteCardId = 'card-unreadable';
    mockCardStatus = 'LOCKED';
    mockRefetchCards.mockRejectedValueOnce(new Error('Network request failed'));
    const screen = await renderReplaceScreen();

    await pressText(screen, 'Lost card');
    await pressText(screen, 'Continue');

    expect(mockLockCard).not.toHaveBeenCalled();
    expect(toastShow).toHaveBeenCalled();
    expect(screen.queryByText('Delivery options')).toBeNull();

    await pressText(screen, 'Continue');

    expect(screen.getByText('Delivery options')).toBeTruthy();
  });

  /** An earlier decision's unlock may land after the first step went on. */
  it('reads a lost card again right before its request goes, and locks it again when it reads active', async () => {
    mockRouteCardId = 'card-active-at-submit';
    const rendered = await renderReplaceScreen();
    await pressText(rendered, 'Lost card');
    await pressText(rendered, 'Continue');

    mockFreshCardStatus = 'ACTIVE';
    await submitFromDelivery(rendered);

    expect(mockLockCard).toHaveBeenCalledTimes(2);
    expect(mockCardStatus).toBe('LOCKED');
    expect(mockCardReplace).toHaveBeenCalledWith(
      expect.objectContaining({ issue: 'lost' }),
      expect.any(Function),
    );
  });

  /** Back while the read before the request is out: the request owns the steps until it
   *  answers, so no damaged decision can unlock the card meanwhile. */
  it('holds the steps while a lost request is on its way', async () => {
    mockRouteCardId = 'card-back-during-submit';
    const rendered = await renderReplaceScreen();
    await pressText(rendered, 'Lost card');
    await pressText(rendered, 'Continue');
    let answerRead: (status: string) => void = () => {};
    mockRefetchCards.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          answerRead = (status) =>
            resolve({
              data: {
                me: { defaultAccount: { cards: [{ id: mockRouteCardId, status }] } },
              },
            });
        }),
    );
    await typeAddress(rendered, { line1: '12 Rue Hélène', postalCode: '10001' });
    await pressText(rendered, 'Continue');
    await act(async () => {
      await fireEvent.press(rendered.getByText('Pay $100.00'));
    });
    expect(mockRefetchCards).toHaveBeenCalledTimes(2);

    const listeners = mockAddListener.mock.calls.filter(([event]) => event === 'beforeRemove');
    const [, onBeforeRemove] = listeners[listeners.length - 1];
    const backEvent = { preventDefault: jest.fn(), data: { action: { type: 'GO_BACK' } } };
    await act(() => onBeforeRemove(backEvent));

    expect(backEvent.preventDefault).toHaveBeenCalled();
    expect(rendered.getByText('Confirm replacement')).toBeTruthy();
    await act(async () => {
      answerRead('LOCKED');
    });
    await flushEffects();

    expect(mockUnlockCard).not.toHaveBeenCalled();
    expect(mockCardReplace).toHaveBeenCalledWith(
      expect.objectContaining({ issue: 'lost' }),
      expect.any(Function),
    );
  });

  /** The card's fresh read before a lost or stolen request has no loading of its own. */
  it('shows the Submit button busy for the whole submit, the read before the request included', async () => {
    mockRouteCardId = 'card-busy-during-read';
    const rendered = await renderReplaceScreen();
    await pressText(rendered, 'Lost card');
    await pressText(rendered, 'Continue');
    let answerRead: (status: string) => void = () => {};
    mockRefetchCards.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          answerRead = (status) =>
            resolve({
              data: {
                me: { defaultAccount: { cards: [{ id: mockRouteCardId, status }] } },
              },
            });
        }),
    );
    await typeAddress(rendered, { line1: '12 Rue Hélène', postalCode: '10001' });
    await pressText(rendered, 'Continue');
    expect(steppedCardLayout().props.loading).toBe(false);

    await act(async () => {
      await fireEvent.press(rendered.getByText('Pay $100.00'));
    });

    expect(mockRefetchCards).toHaveBeenCalledTimes(2);
    expect(steppedCardLayout().props.loading).toBe(true);

    await act(async () => {
      answerRead('LOCKED');
    });
    await flushEffects();

    expect(mockCardReplace).toHaveBeenCalledTimes(1);
    expect(steppedCardLayout().props.loading).toBe(false);
  });

  /** A card the member froze, unfrozen elsewhere, is locked by the read right before the
   *  request: when the request then fails, the member learns the card stays locked. */
  it('says the card stays locked when a request fails after the read before it locked the card', async () => {
    mockRouteCardId = 'card-locked-at-submit';
    mockCardStatus = 'LOCKED';
    const rendered = await renderReplaceScreen();
    await pressText(rendered, 'Lost card');
    await pressText(rendered, 'Continue');
    mockFreshCardStatus = 'ACTIVE';
    mockCardReplace.mockResolvedValueOnce(FAILED);

    await submitFromDelivery(rendered);

    expect(mockLockCard).toHaveBeenCalledTimes(1);
    expect(toastShow).toHaveBeenCalledWith(
      expect.objectContaining({
        message:
          'Your card was locked but the replacement failed. Please contact support for assistance.',
      }),
    );
  });

  it("asks for nothing while a lost card that reads active can't be locked again", async () => {
    mockRouteCardId = 'card-unlockable-at-submit';
    const rendered = await renderReplaceScreen();
    await pressText(rendered, 'Lost card');
    await pressText(rendered, 'Continue');

    mockFreshCardStatus = 'ACTIVE';
    mockLockCard.mockResolvedValueOnce('failed');
    await submitFromDelivery(rendered);

    expect(mockLockCard).toHaveBeenCalledTimes(2);
    expect(mockCardReplace).not.toHaveBeenCalled();
  });

  /** A lock of the flow's that the member undid elsewhere is gone, so a later freeze of
   *  theirs is never unlocked. */
  it('forgets its lock once the card is seen unlocked', async () => {
    mockRouteCardId = 'card-undone';
    const first = await renderReplaceScreen();
    await pressText(first, 'Lost card');
    await pressText(first, 'Continue');
    await first.unmount();

    mockCardStatus = 'ACTIVE';
    const unlockedSince = await renderReplaceScreen();
    await unlockedSince.unmount();

    mockCardStatus = 'LOCKED';
    const frozenAgain = await renderReplaceScreen();
    await pressText(frozenAgain, 'Damaged card');
    await pressText(frozenAgain, 'Continue');

    expect(mockUnlockCard).not.toHaveBeenCalled();
  });

  /** Leaving the screen after the lock and coming back still knows the lock is the
   *  flow's, so damaged unlocks it. */
  it('unlocks its own lock after the screen is left and opened again', async () => {
    mockRouteCardId = 'card-reopened';
    const first = await renderReplaceScreen();
    await pressText(first, 'Lost card');
    await pressText(first, 'Continue');
    await first.unmount();

    const second = await renderReplaceScreen();
    await pressText(second, 'Damaged card');
    await pressText(second, 'Continue');

    expect(mockUnlockCard).toHaveBeenCalledWith('card-reopened');
    expect(second.getByText('Delivery options')).toBeTruthy();
  });

  /** A lock still on its way when the member leaves lands after they come back: the
   *  new screen waits for it, so damaged then finds the flow's lock and undoes it. */
  it('waits for a lock still on its way from a screen left since, and unlocks it for damaged', async () => {
    mockRouteCardId = 'card-late-lock';
    let finishLock: () => void = () => {};
    mockLockCard.mockImplementationOnce(
      () =>
        new Promise<string>((resolve) => {
          finishLock = () => {
            mockCardStatus = 'LOCKED';
            resolve('done');
          };
        }),
    );
    const first = await renderReplaceScreen();
    await pressText(first, 'Lost card');
    await pressText(first, 'Continue');
    await first.unmount();

    const second = await renderReplaceScreen();
    await pressText(second, 'Damaged card');
    await pressText(second, 'Continue');
    expect(mockUnlockCard).not.toHaveBeenCalled();
    expect(second.queryByText('Delivery options')).toBeNull();

    await act(async () => finishLock());

    expect(mockUnlockCard).toHaveBeenCalledTimes(1);
    expect(mockUnlockCard).toHaveBeenCalledWith('card-late-lock');
    expect(mockCardStatus).toBe('ACTIVE');
    expect(second.getByText('Delivery options')).toBeTruthy();
  });

  /** The other way round: an unlock still on its way lands after the member comes back
   *  and picks lost, which then locks the card again. */
  it('waits for an unlock still on its way from a screen left since, and locks again for lost', async () => {
    mockRouteCardId = 'card-late-unlock';
    let finishUnlock: () => void = () => {};
    mockUnlockCard.mockImplementationOnce(
      () =>
        new Promise<string>((resolve) => {
          finishUnlock = () => {
            mockCardStatus = 'ACTIVE';
            resolve('done');
          };
        }),
    );
    const first = await renderReplaceScreen();
    await pressText(first, 'Lost card');
    await pressText(first, 'Continue');
    await goBack();
    await pressText(first, 'Damaged card');
    await pressText(first, 'Continue');
    await first.unmount();

    const second = await renderReplaceScreen();
    await pressText(second, 'Lost card');
    await pressText(second, 'Continue');
    expect(mockLockCard).toHaveBeenCalledTimes(1);

    await act(async () => finishUnlock());

    expect(mockLockCard).toHaveBeenCalledTimes(2);
    expect(mockCardStatus).toBe('LOCKED');
    expect(second.getByText('Delivery options')).toBeTruthy();
  });

  /** After an unlock that lands from a screen left since, the status read before it is
   *  out of date: a lost card that then can't be read is locked, never left usable. */
  it("locks a lost card that can't be read after an unlock lands from a screen left since", async () => {
    mockRouteCardId = 'card-late-unlock-unread';
    let finishUnlock: () => void = () => {};
    mockUnlockCard.mockImplementationOnce(
      () =>
        new Promise<string>((resolve) => {
          finishUnlock = () => {
            mockCardStatus = 'ACTIVE';
            resolve('done');
          };
        }),
    );
    const first = await renderReplaceScreen();
    await pressText(first, 'Lost card');
    await pressText(first, 'Continue');
    await goBack();
    await pressText(first, 'Damaged card');
    await pressText(first, 'Continue');
    await first.unmount();

    const second = await renderReplaceScreen();
    await pressText(second, 'Lost card');
    await pressText(second, 'Continue');
    mockRefetchCards.mockRejectedValue(new Error('Network error'));
    await act(async () => finishUnlock());

    expect(mockLockCard).toHaveBeenCalledTimes(2);
    expect(mockCardStatus).toBe('LOCKED');
    expect(second.getByText('Delivery options')).toBeTruthy();
  });

  /** The member froze the card on the dashboard while the flow's lock was on its way: the
   *  freeze is theirs, so damaged never unlocks it. */
  it("leaves a card the member froze while the flow's lock was on its way", async () => {
    mockRouteCardId = 'card-frozen-meanwhile';
    let finishLock: () => void = () => {};
    mockLockCard.mockImplementationOnce(
      () =>
        new Promise<string>((resolve) => {
          finishLock = () => {
            mockCardStatus = 'LOCKED';
            resolve('done');
          };
        }),
    );
    const first = await renderReplaceScreen();
    await pressText(first, 'Lost card');
    await pressText(first, 'Continue');
    await first.unmount();

    forgetFlowLock('card-frozen-meanwhile');
    await act(async () => finishLock());

    const second = await renderReplaceScreen();
    await pressText(second, 'Damaged card');
    await pressText(second, 'Continue');

    expect(mockUnlockCard).not.toHaveBeenCalled();
    expect(second.getByText('Delivery options')).toBeTruthy();
  });

  /** A lock whose answer was lost and that couldn't be read back is still the flow's to
   *  check after the member leaves and comes back: the card reading locked then is the
   *  flow's lock, not a freeze of theirs, so damaged undoes it, once. */
  it("unlocks a lock it couldn't confirm after the screen is left and opened again", async () => {
    mockRouteCardId = 'card-unconfirmed-reopened';
    mockLockCard.mockImplementationOnce(async () => {
      mockFreshCardStatus = 'LOCKED';
      return 'unconfirmed';
    });
    const first = await renderReplaceScreen();
    await pressText(first, 'Lost card');
    await pressText(first, 'Continue');
    expect(first.queryByText('Delivery options')).toBeNull();
    await first.unmount();

    mockCardStatus = 'LOCKED';
    const second = await renderReplaceScreen();
    await pressText(second, 'Damaged card');
    await pressText(second, 'Continue');

    expect(mockUnlockCard).toHaveBeenCalledTimes(1);
    expect(mockUnlockCard).toHaveBeenCalledWith('card-unconfirmed-reopened');
    expect(second.getByText('Delivery options')).toBeTruthy();
  });

  it('turns the reasons off while the card is being locked', async () => {
    let finishLock: () => void = () => {};
    mockLockCard.mockImplementationOnce(
      () =>
        new Promise<string>((resolve) => {
          finishLock = () => {
            mockCardStatus = 'LOCKED';
            resolve('done');
          };
        }),
    );

    const rendered = await renderReplaceScreen();
    await pressText(rendered, 'Lost card');
    await pressText(rendered, 'Continue');

    const damaged = rendered.getByRole('radio', { name: /Damaged card/ });
    expect(damaged.props.accessibilityState).toEqual(expect.objectContaining({ disabled: true }));

    await act(async () => finishLock());
  });

  it('locks once and stops at delivery for a double tap on Continue', async () => {
    let finishLock: () => void = () => {};
    mockLockCard.mockImplementationOnce(
      () =>
        new Promise<string>((resolve) => {
          finishLock = () => {
            mockCardStatus = 'LOCKED';
            resolve('done');
          };
        }),
    );

    const rendered = await renderReplaceScreen();
    await pressText(rendered, 'Lost card');
    // fireEvent runs the handler inside act() but does not wait for the promise it returns,
    // so the lock stays out until finishLock(): let the first press settle, then tap again.
    const continueButton = rendered.getByText('Continue');
    const firstPress = fireEvent.press(continueButton);
    await new Promise<void>((resolve) => {
      setImmediate(resolve);
    });
    await act(async () => {
      await fireEvent.press(continueButton);
    });
    await act(async () => {
      finishLock();
      await firstPress;
    });

    expect(mockLockCard).toHaveBeenCalledTimes(1);
    expect(rendered.getByText('Delivery options')).toBeTruthy();
    expect(rendered.queryByText('Confirm replacement')).toBeNull();
  });

  it('sends one request for a double tap on Submit', async () => {
    let finish: (outcome: unknown) => void = () => {};
    mockCardReplace.mockImplementationOnce(
      () =>
        new Promise<unknown>((resolve) => {
          finish = resolve;
        }),
    );

    const rendered = await renderReplaceScreen();
    await pressText(rendered, 'Damaged card');
    await pressText(rendered, 'Continue');
    await typeAddress(rendered, { line1: '12 Rue Hélène', postalCode: '10001' });
    await pressText(rendered, 'Continue');
    await act(async () => {
      await fireEvent.press(rendered.getByText('Pay $100.00'));
    });
    /** The button is busy now: a second tap that landed before reaches the handler. */
    await forceSubmit();
    await act(async () => finish(REQUESTED));

    expect(mockCardReplace).toHaveBeenCalledTimes(1);
    expect(mockReplace).toHaveBeenCalledTimes(1);
  });

  describe('loading', () => {
    it('shows only a spinner while the card is loading', async () => {
      mockUseCardData.mockReturnValue({ card: undefined, loading: true });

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
      mockUseShippingAddressData.mockReturnValue({ initialAddress: null, loading: true });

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

    it('keeps Continue on the delivery step until the address is ready', async () => {
      const rendered = await render(
        <ContextForScreen>
          <ReplaceCardScreen />
        </ContextForScreen>,
      );

      await flushEffects();
      const { getByText } = rendered;

      await act(async () => {
        await fireEvent.press(getByText('Damaged card'));
      });
      await act(async () => {
        await fireEvent.press(getByText('Continue'));
      });

      const layout = steppedCardLayout();
      expect(layout.props.buttonLabel).toBe('Continue');
      expect(layout.props.isButtonDisabled).toBe(true);
      expect(layout.props.icon).toBe('delivery');

      await fillAddress(rendered);

      expect(steppedCardLayout().props.buttonLabel).toBe('Continue');
      expect(steppedCardLayout().props.isButtonDisabled).toBe(false);
    });

    it('shows no confirm content when Confirm is reached without an issue', async () => {
      mockUseReplaceCardFlow.mockImplementation((...args: unknown[]) => ({
        ...actualUseReplaceCardFlow(...args),
        currentStep: 'Confirm',
        stepNumber: 3,
      }));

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
      mockUseCardData.mockReturnValue({ card: undefined, loading: false });

      await render(
        <ContextForScreen>
          <ReplaceCardScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      expect(steppedCardLayout().props.steps).toHaveLength(3);
    });

    it('offers no KYC address to delivery and starts a blank draft when none is saved', async () => {
      mockUseShippingAddressData.mockReturnValue({
        initialAddress: null,
        kycAddress: null,
        phone: PHONE,
        loading: false,
      });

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
      expect(delivery.props.kycAddress).toBeNull();
      expect(delivery.props.useKycAddress).toBe(false);
      expect(delivery.props.selectedDelivery).toBe('courier');
      expect(delivery.props.customAddress).toEqual(
        expect.objectContaining({ firstName: '', lastName: '', line1: '', city: '' }),
      );
    });
  });

  describe('replace failure after locking', () => {
    it('tells the user the card is locked when replace fails for a lost card', async () => {
      mockCardReplace.mockResolvedValueOnce(FAILED);

      const rendered = await render(
        <ContextForScreen>
          <ReplaceCardScreen />
        </ContextForScreen>,
      );

      await flushEffects();
      const { getByText } = rendered;

      await act(async () => {
        await fireEvent.press(getByText('Lost card'));
      });
      await act(async () => {
        await fireEvent.press(getByText('Continue'));
      });
      await fillAddress(rendered);
      await act(async () => {
        await fireEvent.press(getByText('Continue'));
      });
      await act(async () => {
        await fireEvent.press(getByText('Pay $100.00'));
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
      mockCardReplace.mockResolvedValueOnce(FAILED);

      const rendered = await render(
        <ContextForScreen>
          <ReplaceCardScreen />
        </ContextForScreen>,
      );

      await flushEffects();
      const { getByText } = rendered;

      await act(async () => {
        await fireEvent.press(getByText('Damaged card'));
      });
      await act(async () => {
        await fireEvent.press(getByText('Continue'));
      });
      await fillAddress(rendered);
      await act(async () => {
        await fireEvent.press(getByText('Continue'));
      });
      await act(async () => {
        await fireEvent.press(getByText('Pay $100.00'));
      });

      expect(toastShow).not.toHaveBeenCalled();
    });
  });
});

/** A lock, an unlock or a read the network never answers: the screen opened again goes
 *  on after the wait, reading the card fresh only when the stuck decision sent a change. */
describe('ReplaceCardScreen after a request that never answers', () => {
  beforeEach(() => {
    resetMocks();
    /** Only the wait is faked: rendering settles on the real immediates. */
    jest.useFakeTimers({ doNotFake: ['setImmediate', 'nextTick', 'queueMicrotask'] });
  });

  afterEach(async () => {
    jest.useRealTimers();
    jest.restoreAllMocks();
    await flushEffects();
  });

  const waitOutThePreviousDecision = () =>
    act(async () => {
      jest.advanceTimersByTime(PREVIOUS_DECISION_WAIT_MS);
    });

  it('reads the card fresh after a lock that never answered, and unlocks it for damaged', async () => {
    mockRouteCardId = 'card-hung-lock';
    mockLockCard.mockImplementationOnce(() => new Promise<string>(() => {}));
    const first = await renderReplaceScreen();
    await pressText(first, 'Lost card');
    await pressText(first, 'Continue');
    await first.unmount();

    mockFreshCardStatus = 'LOCKED';
    const second = await renderReplaceScreen();
    await pressText(second, 'Damaged card');
    await pressText(second, 'Continue');
    expect(mockUnlockCard).not.toHaveBeenCalled();
    await waitOutThePreviousDecision();

    expect(mockUnlockCard).toHaveBeenCalledTimes(1);
    expect(second.getByText('Delivery options')).toBeTruthy();
  });

  /** The accepted limit: a lock sent and still unanswered past the wait can reach
   *  blink-card after the next decision read the card, and the app can't call it back.
   *  The flow sends nothing more for it and stays where the member is. */
  it('sends nothing more when a lock that never answered lands after the next decision read the card unlocked', async () => {
    mockRouteCardId = 'card-late-opposite-lock';
    let landLock: () => void = () => {};
    mockLockCard.mockImplementationOnce(
      () =>
        new Promise<string>((resolve) => {
          landLock = () => {
            mockCardStatus = 'LOCKED';
            resolve('done');
          };
        }),
    );
    const first = await renderReplaceScreen();
    await pressText(first, 'Lost card');
    await pressText(first, 'Continue');
    await first.unmount();

    mockFreshCardStatus = 'ACTIVE';
    const second = await renderReplaceScreen();
    await pressText(second, 'Damaged card');
    await pressText(second, 'Continue');
    await waitOutThePreviousDecision();
    expect(second.getByText('Delivery options')).toBeTruthy();

    await act(async () => landLock());

    expect(mockLockCard).toHaveBeenCalledTimes(1);
    expect(mockUnlockCard).not.toHaveBeenCalled();
    expect(mockCardStatus).toBe('LOCKED');
    expect(second.getByText('Delivery options')).toBeTruthy();
  });

  /** A fresh read that answers only when the test says so. */
  const holdNextRead = () => {
    let answer: (status: string) => void = () => {};
    mockRefetchCards.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          answer = (status) =>
            resolve({
              data: {
                me: { defaultAccount: { cards: [{ id: mockRouteCardId, status }] } },
              },
            });
        }),
    );
    return (status: string) => act(async () => answer(status));
  };

  /** A decision the next one stopped waiting for sends nothing once its read answers: a
   *  late unlock would leave the lost card the member then reported usable. */
  it('sends no unlock from a damaged decision the next one stopped waiting for', async () => {
    mockRouteCardId = 'card-overtaken-unlock';
    mockLockCard.mockImplementationOnce(async () => {
      mockCardStatus = 'LOCKED';
      mockFreshCardStatus = 'LOCKED';
      return 'unconfirmed';
    });
    const first = await renderReplaceScreen();
    await pressText(first, 'Lost card');
    await pressText(first, 'Continue');
    const answerRead = holdNextRead();
    await pressText(first, 'Damaged card');
    await pressText(first, 'Continue');
    await first.unmount();

    const second = await renderReplaceScreen();
    await pressText(second, 'Lost card');
    await pressText(second, 'Continue');
    await waitOutThePreviousDecision();
    expect(second.getByText('Delivery options')).toBeTruthy();
    await answerRead('LOCKED');

    expect(mockUnlockCard).not.toHaveBeenCalled();
    expect(mockCardStatus).toBe('LOCKED');
  });

  /** Nor a late lock, which would leave the card the member then reported damaged
   *  locked. */
  it('sends no lock from a lost decision the next one stopped waiting for', async () => {
    mockRouteCardId = 'card-overtaken-lock';
    const answerRead = holdNextRead();
    const first = await renderReplaceScreen();
    await pressText(first, 'Lost card');
    await pressText(first, 'Continue');
    await first.unmount();

    const second = await renderReplaceScreen();
    await pressText(second, 'Damaged card');
    await pressText(second, 'Continue');
    await waitOutThePreviousDecision();
    expect(second.getByText('Delivery options')).toBeTruthy();
    await answerRead('ACTIVE');

    expect(mockLockCard).not.toHaveBeenCalled();
    expect(mockCardStatus).toBe('ACTIVE');
  });

  /** The member froze the card on the dashboard while the flow's read was on its way: the
   *  card is theirs now, so the flow sends nothing. */
  it("sends no unlock once the member freezes the card during the flow's read", async () => {
    mockRouteCardId = 'card-frozen-during-read';
    mockLockCard.mockImplementationOnce(async () => 'unconfirmed');
    const first = await renderReplaceScreen();
    await pressText(first, 'Lost card');
    await pressText(first, 'Continue');
    const answerRead = holdNextRead();
    await pressText(first, 'Damaged card');
    await pressText(first, 'Continue');
    await first.unmount();

    mockCardStatus = 'LOCKED';
    forgetFlowLock('card-frozen-during-read');
    await answerRead('LOCKED');

    expect(mockUnlockCard).not.toHaveBeenCalled();
    expect(mockCardStatus).toBe('LOCKED');
  });

  /** An unlock that landed but never answered is read fresh, so lost locks the card again
   *  even while the screen still shows it locked. */
  it('reads the card fresh after an unlock that never answered, and locks it again for lost', async () => {
    mockRouteCardId = 'card-hung-unlock';
    const first = await renderReplaceScreen();
    await pressText(first, 'Lost card');
    await pressText(first, 'Continue');
    await goBack();
    mockUnlockCard.mockImplementationOnce(() => {
      mockFreshCardStatus = 'ACTIVE';
      return new Promise<string>(() => {});
    });
    await pressText(first, 'Damaged card');
    await pressText(first, 'Continue');
    await first.unmount();

    const second = await renderReplaceScreen();
    await pressText(second, 'Lost card');
    await pressText(second, 'Continue');
    await waitOutThePreviousDecision();

    expect(mockLockCard).toHaveBeenCalledTimes(2);
    expect(mockCardStatus).toBe('LOCKED');
    expect(second.getByText('Delivery options')).toBeTruthy();
  });

  /** Lost, then damaged, left while the unlock is out. The next lost decision stops
   *  waiting for it and reads the card still locked; the unlock then lands. */
  it('locks the card again when an unlock the next lost decision stopped waiting for lands late', async () => {
    mockRouteCardId = 'card-late-unlock';
    const first = await renderReplaceScreen();
    await pressText(first, 'Lost card');
    await pressText(first, 'Continue');
    await goBack();
    let landUnlock: () => void = () => {};
    mockUnlockCard.mockImplementationOnce(
      () =>
        new Promise<string>((resolve) => {
          landUnlock = () => {
            mockCardStatus = 'ACTIVE';
            resolve('done');
          };
        }),
    );
    await pressText(first, 'Damaged card');
    await pressText(first, 'Continue');
    await first.unmount();

    mockFreshCardStatus = 'LOCKED';
    const second = await renderReplaceScreen();
    await pressText(second, 'Lost card');
    await pressText(second, 'Continue');
    await waitOutThePreviousDecision();
    expect(second.getByText('Delivery options')).toBeTruthy();
    mockFreshCardStatus = null;
    await act(async () => landUnlock());

    expect(mockLockCard).toHaveBeenCalledTimes(2);
    expect(mockCardStatus).toBe('LOCKED');
    expect(second.getByText('Delivery options')).toBeTruthy();
  });

  /** The request went before the late unlock answered: its reason still stands. */
  it('locks the card again when an unlock the next lost decision stopped waiting for lands after the request went', async () => {
    mockRouteCardId = 'card-late-unlock-after-request';
    const first = await renderReplaceScreen();
    await pressText(first, 'Lost card');
    await pressText(first, 'Continue');
    await goBack();
    let landUnlock: () => void = () => {};
    mockUnlockCard.mockImplementationOnce(
      () =>
        new Promise<string>((resolve) => {
          landUnlock = () => {
            mockCardStatus = 'ACTIVE';
            resolve('done');
          };
        }),
    );
    await pressText(first, 'Damaged card');
    await pressText(first, 'Continue');
    await first.unmount();

    mockFreshCardStatus = 'LOCKED';
    const second = await renderReplaceScreen();
    await pressText(second, 'Lost card');
    await pressText(second, 'Continue');
    await waitOutThePreviousDecision();
    await submitFromDelivery(second);
    expect(mockCardReplace).toHaveBeenCalledWith(
      expect.objectContaining({ issue: 'lost' }),
      expect.any(Function),
    );
    mockFreshCardStatus = null;
    await act(async () => landUnlock());

    expect(mockLockCard).toHaveBeenCalledTimes(2);
    expect(mockCardStatus).toBe('LOCKED');

    /** That lock belongs to the request: a later visit has no lock of its own to undo. */
    await second.unmount();
    const third = await renderReplaceScreen();
    await pressText(third, 'Damaged card');
    await pressText(third, 'Continue');

    expect(mockUnlockCard).toHaveBeenCalledTimes(1);
    expect(mockCardStatus).toBe('LOCKED');
  });

  it('sends no lock again for a late unlock once the member froze or unfroze the card since', async () => {
    mockRouteCardId = 'card-late-unlock-taken-over';
    const first = await renderReplaceScreen();
    await pressText(first, 'Lost card');
    await pressText(first, 'Continue');
    await goBack();
    let landUnlock: () => void = () => {};
    mockUnlockCard.mockImplementationOnce(
      () =>
        new Promise<string>((resolve) => {
          landUnlock = () => {
            mockCardStatus = 'ACTIVE';
            resolve('done');
          };
        }),
    );
    await pressText(first, 'Damaged card');
    await pressText(first, 'Continue');
    await first.unmount();

    mockFreshCardStatus = 'LOCKED';
    const second = await renderReplaceScreen();
    await pressText(second, 'Lost card');
    await pressText(second, 'Continue');
    await waitOutThePreviousDecision();
    forgetFlowLock('card-late-unlock-taken-over');
    await act(async () => landUnlock());

    expect(mockLockCard).toHaveBeenCalledTimes(1);
  });

  it('leaves a card the member froze when the stuck decision only read it', async () => {
    mockRouteCardId = 'card-hung-read';
    mockCardStatus = 'LOCKED';
    mockRefetchCards.mockImplementationOnce(() => new Promise(() => {}));
    const first = await renderReplaceScreen();
    await pressText(first, 'Lost card');
    await pressText(first, 'Continue');
    await first.unmount();

    const second = await renderReplaceScreen();
    await pressText(second, 'Damaged card');
    await pressText(second, 'Continue');
    await waitOutThePreviousDecision();

    expect(mockLockCard).not.toHaveBeenCalled();
    expect(mockUnlockCard).not.toHaveBeenCalled();
    expect(second.getByText('Delivery options')).toBeTruthy();
  });
});

/** A request still out: the steps hold for a while, and the lock is the request's once
 *  it went or may have gone. */
describe('ReplaceCardScreen with its request out', () => {
  beforeEach(() => {
    resetMocks();
    jest.useFakeTimers({ doNotFake: ['setImmediate', 'nextTick', 'queueMicrotask'] });
  });

  afterEach(async () => {
    jest.useRealTimers();
    jest.restoreAllMocks();
    await flushEffects();
  });

  const waitOutThePreviousDecision = () =>
    act(async () => {
      jest.advanceTimersByTime(PREVIOUS_DECISION_WAIT_MS);
    });

  const pressBack = async () => {
    const listeners = mockAddListener.mock.calls.filter(([event]) => event === 'beforeRemove');
    const [, onBeforeRemove] = listeners[listeners.length - 1];
    const backEvent = { preventDefault: jest.fn(), data: { action: { type: 'GO_BACK' } } };
    await act(() => onBeforeRemove(backEvent));
    return backEvent;
  };

  it('lets the member leave a request that never answers once the hold is over, never stepping back', async () => {
    mockRouteCardId = 'card-request-never-answers';
    mockCardReplace.mockImplementationOnce(() => new Promise(() => {}));
    const rendered = await renderReplaceScreen();
    await pressText(rendered, 'Damaged card');
    await pressText(rendered, 'Continue');
    await submitFromDelivery(rendered);

    expect((await pressBack()).preventDefault).toHaveBeenCalled();
    await waitOutThePreviousDecision();

    expect((await pressBack()).preventDefault).not.toHaveBeenCalled();
    expect(rendered.getByText('Confirm replacement')).toBeTruthy();
  });

  /** A reset, such as a finished top-up's to Home, isn't Back: it goes through. */
  it('lets a reset through while the request is out', async () => {
    mockCardReplace.mockImplementationOnce(() => new Promise(() => {}));
    const rendered = await renderReplaceScreen();
    await reachConfirm(rendered);
    await pressText(rendered, 'Pay $100.00');
    const listeners = mockAddListener.mock.calls.filter(([event]) => event === 'beforeRemove');
    const [, onBeforeRemove] = listeners[listeners.length - 1];
    const resetEvent = { preventDefault: jest.fn(), data: { action: { type: 'RESET' } } };

    await act(() => onBeforeRemove(resetEvent));

    expect(resetEvent.preventDefault).not.toHaveBeenCalled();
  });

  /** A payment whose answer was lost, or that blink-card couldn't finish, may be charged:
   *  going back to damaged keeps the card reported lost locked. */
  it('keeps a lost card locked once its payment may be charged and the member picks damaged', async () => {
    mockRouteCardId = 'card-lost-not-paid';
    mockPayReplacement.mockResolvedValueOnce('notPaid');
    const rendered = await renderReplaceScreen();
    await reachConfirm(rendered, 'Lost card');
    await pressText(rendered, 'Pay $100.00');
    expect(mockPayReplacement).toHaveBeenCalledTimes(1);

    await goBack();
    await goBack();
    await pressText(rendered, 'Damaged card');
    await pressText(rendered, 'Continue');

    expect(mockUnlockCard).not.toHaveBeenCalled();
    expect(mockCardStatus).toBe('LOCKED');
  });

  /** The request may still go once the screen is gone: a later damaged keeps the lock. */
  it('leaves the lock to a lost request still out when the screen is left', async () => {
    mockRouteCardId = 'card-left-with-request-out';
    mockCardReplace.mockImplementationOnce(() => new Promise(() => {}));
    const first = await renderReplaceScreen();
    await pressText(first, 'Lost card');
    await pressText(first, 'Continue');
    await submitFromDelivery(first);
    await first.unmount();

    const second = await renderReplaceScreen();
    await pressText(second, 'Damaged card');
    await pressText(second, 'Continue');

    expect(mockUnlockCard).not.toHaveBeenCalled();
    expect(mockCardStatus).toBe('LOCKED');
  });

  /** The card's read right before the request fails once the member left, so the request
   *  never goes. */
  it('gives the lock back to the flow when the read before the request fails after the screen is left', async () => {
    mockRouteCardId = 'card-read-fails-after-leaving';
    const first = await renderReplaceScreen();
    await pressText(first, 'Lost card');
    await pressText(first, 'Continue');
    let failRead: () => void = () => undefined;
    mockRefetchCards.mockImplementationOnce(
      () =>
        new Promise((_, reject) => {
          failRead = () => reject(new Error('Network error'));
        }),
    );
    await submitFromDelivery(first);
    await waitOutThePreviousDecision();
    expect((await pressBack()).preventDefault).not.toHaveBeenCalled();
    await first.unmount();
    await act(async () => failRead());

    const second = await renderReplaceScreen();
    await pressText(second, 'Damaged card');
    await pressText(second, 'Continue');

    expect(mockCardReplace).not.toHaveBeenCalled();
    expect(mockUnlockCard).toHaveBeenCalledTimes(1);
    expect(mockCardStatus).toBe('ACTIVE');
  });

  /** blink-card refuses the request once the member left. */
  it('gives the lock back to the flow when the request is refused after the screen is left', async () => {
    mockRouteCardId = 'card-refused-after-leaving';
    let refuse: () => void = () => undefined;
    mockCardReplace.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          refuse = () => resolve(FAILED);
        }),
    );
    const first = await renderReplaceScreen();
    await pressText(first, 'Lost card');
    await pressText(first, 'Continue');
    await submitFromDelivery(first);
    expect(mockCardReplace).toHaveBeenCalledTimes(1);
    await waitOutThePreviousDecision();
    await first.unmount();
    await act(async () => refuse());

    const second = await renderReplaceScreen();
    await pressText(second, 'Damaged card');
    await pressText(second, 'Continue');

    expect(mockUnlockCard).toHaveBeenCalledTimes(1);
    expect(mockCardStatus).toBe('ACTIVE');
  });

  /** The member left a request out, asked again on a new visit, and the first one is
   *  refused after the second went. */
  it('keeps the lock with a newer request when an older one is refused after it went', async () => {
    mockRouteCardId = 'card-older-refused-after-newer';
    let refuseOlder: () => void = () => undefined;
    mockCardReplace
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            refuseOlder = () => resolve(FAILED);
          }),
      )
      .mockImplementationOnce(() => Promise.resolve(UNKNOWN));
    const first = await renderReplaceScreen();
    await pressText(first, 'Lost card');
    await pressText(first, 'Continue');
    await submitFromDelivery(first);
    await waitOutThePreviousDecision();
    await first.unmount();
    const second = await renderReplaceScreen();
    await pressText(second, 'Lost card');
    await pressText(second, 'Continue');
    await submitFromDelivery(second);
    expect(mockCardReplace).toHaveBeenCalledTimes(2);
    await second.unmount();

    await act(async () => refuseOlder());
    const third = await renderReplaceScreen();
    await pressText(third, 'Damaged card');
    await pressText(third, 'Continue');

    expect(mockUnlockCard).not.toHaveBeenCalled();
    expect(mockCardStatus).toBe('LOCKED');
  });

  /** The member froze the card elsewhere while the request was out, and it's refused. */
  it("leaves the member's own freeze when the request is refused after they took the card over", async () => {
    mockRouteCardId = 'card-refused-after-member-froze';
    let refuse: () => void = () => undefined;
    mockCardReplace.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          refuse = () => resolve(FAILED);
        }),
    );
    const first = await renderReplaceScreen();
    await pressText(first, 'Lost card');
    await pressText(first, 'Continue');
    await submitFromDelivery(first);
    await waitOutThePreviousDecision();
    await first.unmount();
    forgetFlowLock(mockRouteCardId);
    await act(async () => refuse());

    const second = await renderReplaceScreen();
    await pressText(second, 'Damaged card');
    await pressText(second, 'Continue');

    expect(mockUnlockCard).not.toHaveBeenCalled();
    expect(mockCardStatus).toBe('LOCKED');
  });

  /** The lock the next lost decision stopped waiting for lands once the request went. */
  it('leaves the lock to the request when a lock left behind lands after it went', async () => {
    mockRouteCardId = 'card-late-lock-after-request';
    let landLock: () => void = () => undefined;
    mockLockCard.mockImplementationOnce(
      () =>
        new Promise<string>((resolve) => {
          landLock = () => {
            mockCardStatus = 'LOCKED';
            resolve('done');
          };
        }),
    );
    const first = await renderReplaceScreen();
    await pressText(first, 'Lost card');
    await pressText(first, 'Continue');
    await first.unmount();

    const second = await renderReplaceScreen();
    await pressText(second, 'Lost card');
    await pressText(second, 'Continue');
    await waitOutThePreviousDecision();
    await submitFromDelivery(second);
    expect(mockCardReplace).toHaveBeenCalledWith(
      expect.objectContaining({ issue: 'lost' }),
      expect.any(Function),
    );
    await act(async () => landLock());
    await second.unmount();

    const third = await renderReplaceScreen();
    await pressText(third, 'Damaged card');
    await pressText(third, 'Continue');

    expect(mockUnlockCard).not.toHaveBeenCalled();
    expect(mockCardStatus).toBe('LOCKED');
  });

  /** blink-card refuses the unlock the next lost decision stopped waiting for. */
  it('leaves the lock to the request when an unlock left behind is refused after it went', async () => {
    mockRouteCardId = 'card-late-refused-unlock-after-request';
    const first = await renderReplaceScreen();
    await pressText(first, 'Lost card');
    await pressText(first, 'Continue');
    await goBack();
    let refuseUnlock: () => void = () => undefined;
    mockUnlockCard.mockImplementationOnce(
      () =>
        new Promise<string>((resolve) => {
          refuseUnlock = () => resolve('failed');
        }),
    );
    await pressText(first, 'Damaged card');
    await pressText(first, 'Continue');
    await first.unmount();

    const second = await renderReplaceScreen();
    await pressText(second, 'Lost card');
    await pressText(second, 'Continue');
    await waitOutThePreviousDecision();
    await submitFromDelivery(second);
    expect(mockCardReplace).toHaveBeenCalledWith(
      expect.objectContaining({ issue: 'lost' }),
      expect.any(Function),
    );
    await act(async () => refuseUnlock());
    await second.unmount();

    const third = await renderReplaceScreen();
    await pressText(third, 'Damaged card');
    await pressText(third, 'Continue');

    expect(mockUnlockCard).toHaveBeenCalledTimes(1);
    expect(mockCardStatus).toBe('LOCKED');
  });
});

/** From the first step to Confirm, with the reason picked and the address typed. */
const reachConfirm = async (rendered: Rendered, reason = 'Damaged card') => {
  await pressText(rendered, reason);
  await pressText(rendered, 'Continue');
  await typeAddress(rendered, { line1: '12 Rue Hélène', postalCode: '10001' });
  await pressText(rendered, 'Continue');
};

/** A physical card's replacement is paid from the Card Balance as it's asked for. */
describe('ReplaceCardScreen payment', () => {
  beforeEach(resetMocks);

  afterEach(async () => {
    await flushEffects();
  });

  it('shows the Pay button busy until the payment answers', async () => {
    let answerPayment: (outcome: string) => void = () => {};
    mockPayReplacement.mockImplementationOnce(
      () =>
        new Promise<string>((resolve) => {
          answerPayment = resolve;
        }),
    );

    const rendered = await renderReplaceScreen();
    await reachConfirm(rendered);
    await act(async () => {
      await fireEvent.press(rendered.getByText('Pay $100.00'));
    });

    expect(mockPayReplacement).toHaveBeenCalledWith('r-1');
    expect(steppedCardLayout().props.loading).toBe(true);

    await act(async () => {
      answerPayment('notPaid');
    });

    expect(steppedCardLayout().props.loading).toBe(false);
  });

  /** blink-card charges its own fixed fee, and the payment sends only the request. */
  it("shows and checks blink-card's fixed fee", async () => {
    mockAvailableSats = 50_000;

    const rendered = await renderReplaceScreen();
    await reachConfirm(rendered);

    expect(rendered.getByText('Pay $100.00')).toBeTruthy();
    expect(rendered.queryByText('Pay $10.00')).toBeNull();
    expect(rendered.getByText('Not enough in your Card Balance')).toBeTruthy();
  });

  /** A link opened another screen over the confirmation while the request was asked for. */
  it('pays nothing for a request asked for on a confirmation left since', async () => {
    let answerRequest: (value: unknown) => void = () => undefined;
    mockCardReplace.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          answerRequest = resolve;
        }),
    );
    const rendered = await renderReplaceScreen();
    await reachConfirm(rendered);
    await pressText(rendered, 'Pay $100.00');

    await leaveForAnotherScreen();
    await act(async () => answerRequest(REQUESTED));

    expect(mockPayReplacement).not.toHaveBeenCalled();
    expect(mockReplace).not.toHaveBeenCalled();
  });

  /** A link opened another screen over the confirmation once the payment was out. */
  describe('a payment that lands while another screen is over the confirmation', () => {
    const payThenCover = async () => {
      let answerPayment: (outcome: string) => void = () => {};
      mockPayReplacement.mockImplementationOnce(
        () =>
          new Promise<string>((resolve) => {
            answerPayment = resolve;
          }),
      );
      const rendered = await renderReplaceScreen();
      await reachConfirm(rendered);
      await pressText(rendered, 'Pay $100.00');
      expect(mockPayReplacement).toHaveBeenCalledWith('r-1');
      await leaveForAnotherScreen();
      await act(async () => answerPayment('paid'));
      return rendered;
    };

    it('leaves the screen on top in place, and shows the request done once back', async () => {
      await payThenCover();
      expect(mockReplace).not.toHaveBeenCalled();

      await comeBackFromAnotherScreen();

      expect(mockReplace).toHaveBeenCalledTimes(1);
      expect(mockReplace).toHaveBeenCalledWith(
        'cardStatusScreen',
        expect.objectContaining({ navigateTo: 'cardDashboardScreen' }),
      );
      expect(mockPayReplacement).toHaveBeenCalledTimes(1);
      expect(mockCardReplace).toHaveBeenCalledTimes(1);
    });

    it('shows the request done once only, however often the screen comes back', async () => {
      await payThenCover();

      await comeBackFromAnotherScreen();
      await leaveForAnotherScreen();
      await comeBackFromAnotherScreen();

      expect(mockReplace).toHaveBeenCalledTimes(1);
    });

    it('shows nothing once the screen is gone before it comes back', async () => {
      const rendered = await payThenCover();

      await rendered.unmount();

      expect(mockReplace).not.toHaveBeenCalled();
    });
  });

  /** Another screen over the confirmation keeps it mounted: the request asked for on that
   *  visit cancels and asks for nothing more. */
  it("tells the request its visit is over once another screen opens over it while it's asked for", async () => {
    let answerRequest: (value: unknown) => void = () => undefined;
    let isVisitCurrent: () => boolean = () => true;
    mockCardReplace.mockImplementationOnce(
      (_request: unknown, isCurrent: () => boolean) =>
        new Promise((resolve) => {
          isVisitCurrent = isCurrent;
          answerRequest = resolve;
        }),
    );
    const rendered = await renderReplaceScreen();
    await reachConfirm(rendered);
    await pressText(rendered, 'Pay $100.00');
    expect(isVisitCurrent()).toBe(true);

    await leaveForAnotherScreen();

    expect(isVisitCurrent()).toBe(false);
    await act(async () => answerRequest(REQUESTED));
    expect(mockPayReplacement).not.toHaveBeenCalled();
  });

  it('shows the fee and pays it from the button', async () => {
    const rendered = await renderReplaceScreen();
    await reachConfirm(rendered);

    expect(rendered.getByText('Replacement fee')).toBeTruthy();
    expect(rendered.getByText('The $100.00 fee is paid from your Card Balance')).toBeTruthy();
    expect(rendered.queryByText('Submit request')).toBeNull();

    await pressText(rendered, 'Pay $100.00');

    expect(mockPayReplacement).toHaveBeenCalledWith('r-1');
  });

  it('pays the request it asked for, then shows the new card on its way', async () => {
    const rendered = await renderReplaceScreen();
    await reachConfirm(rendered);
    await pressText(rendered, 'Pay $100.00');

    expect(mockCardReplace).toHaveBeenCalledTimes(1);
    expect(mockPayReplacement).toHaveBeenCalledTimes(1);
    expect(mockReplace).toHaveBeenCalledWith(
      'cardStatusScreen',
      expect.objectContaining({ title: 'Your new card is on the way!' }),
    );
  });

  it("pays nothing when the request couldn't be asked for", async () => {
    mockCardReplace.mockResolvedValueOnce(FAILED);

    const rendered = await renderReplaceScreen();
    await reachConfirm(rendered);
    await pressText(rendered, 'Pay $100.00');

    expect(mockPayReplacement).not.toHaveBeenCalled();
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it("asks for a virtual card's replacement without paying, as blink-card takes none yet", async () => {
    mockUseCardData.mockReturnValue({
      card: VIRTUAL_CARD,
      cards: [VIRTUAL_CARD],
      loading: false,
      refetch: mockRefetchCards,
    });

    const rendered = await renderReplaceScreen();
    await pressText(rendered, 'Damaged card');
    await pressText(rendered, 'Continue');
    await pressText(rendered, 'Submit request');

    expect(mockCardReplace).toHaveBeenCalledTimes(1);
    expect(mockPayReplacement).not.toHaveBeenCalled();
    expect(mockReplace).toHaveBeenCalledWith('cardStatusScreen', expect.anything());
  });

  /** A balance known to be short holds the payment before anything is asked for, so
   *  the member adds funds first. */
  describe('a Card Balance short of the fee', () => {
    it('says so on Confirm, offers to add funds and asks for nothing', async () => {
      mockAvailableSats = 99_999;

      const rendered = await renderReplaceScreen();
      await reachConfirm(rendered);

      expect(rendered.getByText('Not enough in your Card Balance')).toBeTruthy();

      await pressText(rendered, 'Pay $100.00');

      expect(mockCardReplace).not.toHaveBeenCalled();
      expect(mockPayReplacement).not.toHaveBeenCalled();

      await pressText(rendered, 'Add funds');

      expect(mockNavigate).toHaveBeenCalledWith('conversionDetails', {
        destination: CARD,
      });
    });

    it('pays once the balance covers the fee', async () => {
      mockAvailableSats = 100_000;

      const rendered = await renderReplaceScreen();
      await reachConfirm(rendered);

      expect(rendered.queryByText('Not enough in your Card Balance')).toBeNull();

      await pressText(rendered, 'Pay $100.00');

      expect(mockPayReplacement).toHaveBeenCalledWith('r-1');
    });

    it("leaves it to blink-card while the balance isn't known", async () => {
      mockAvailableSats = undefined;

      const rendered = await renderReplaceScreen();
      await reachConfirm(rendered);
      await pressText(rendered, 'Pay $100.00');

      expect(rendered.queryByText('Not enough in your Card Balance')).toBeNull();
      expect(mockPayReplacement).toHaveBeenCalledWith('r-1');
    });

    /** blink-card prices the fee itself, so it can find the balance short when the app
     *  didn't. */
    it('says so and reads the balance again when blink-card finds it short', async () => {
      mockPayReplacement.mockResolvedValueOnce('shortOfBalance');

      const rendered = await renderReplaceScreen();
      await reachConfirm(rendered);
      await pressText(rendered, 'Pay $100.00');

      expect(mockReplace).not.toHaveBeenCalled();
      expect(toastShow).toHaveBeenCalledWith(
        expect.objectContaining({
          message: 'Add funds to cover the $100.00 fee, then pay again.',
        }),
      );
      expect(mockRefetchBalance).toHaveBeenCalled();
    });

    /** Nothing was charged, and blink-card hands the open request back for the same
     *  choices. */
    it('pays the same request once funds are added', async () => {
      mockPayReplacement.mockResolvedValueOnce('shortOfBalance');

      const rendered = await renderReplaceScreen();
      await reachConfirm(rendered);
      await pressText(rendered, 'Pay $100.00');
      await pressText(rendered, 'Pay $100.00');

      expect(mockPayReplacement).toHaveBeenNthCalledWith(2, 'r-1');
      expect(mockReplace).toHaveBeenCalledWith('cardStatusScreen', expect.anything());
    });

    it("offers to add funds once blink-card finds it short where the app didn't, until the balance moves", async () => {
      mockPayReplacement.mockResolvedValueOnce('shortOfBalance');

      const rendered = await renderReplaceScreen();
      await reachConfirm(rendered);
      expect(rendered.queryByText('Not enough in your Card Balance')).toBeNull();
      await pressText(rendered, 'Pay $100.00');

      expect(rendered.getByText('Not enough in your Card Balance')).toBeTruthy();
      await pressText(rendered, 'Add funds');
      expect(mockNavigate).toHaveBeenCalledWith('conversionDetails', {
        destination: CARD,
      });

      mockAvailableSats = 600_000;
      await rendered.rerender(
        <ContextForScreen>
          <ReplaceCardScreen />
        </ContextForScreen>,
      );
      await flushEffects();

      expect(rendered.queryByText('Not enough in your Card Balance')).toBeNull();
    });

    /** Pay again after the refusal: Add funds waits for it, as Back does, so nothing is
     *  paid behind the Transfer. */
    it('holds Add funds while a payment asked for again is on its way', async () => {
      mockPayReplacement.mockResolvedValueOnce('shortOfBalance');
      const rendered = await renderReplaceScreen();
      await reachConfirm(rendered);
      await pressText(rendered, 'Pay $100.00');
      let answerRequest: (value: unknown) => void = () => undefined;
      mockCardReplace.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            answerRequest = resolve;
          }),
      );

      await pressText(rendered, 'Pay $100.00');
      await pressText(rendered, 'Add funds');

      expect(mockNavigate).not.toHaveBeenCalled();
      await act(async () => answerRequest(REQUESTED));
      expect(mockPayReplacement).toHaveBeenCalledTimes(2);
      expect(mockReplace).toHaveBeenCalledWith('cardStatusScreen', expect.anything());
    });

    /** The balance wasn't read yet when blink-card refused: learning it is no move. */
    it('keeps the offer to add funds once a balance unknown at the refusal is read, until it moves', async () => {
      mockPayReplacement.mockResolvedValueOnce('shortOfBalance');
      mockAvailableSats = undefined;
      const tree = () => (
        <ContextForScreen>
          <ReplaceCardScreen />
        </ContextForScreen>
      );

      const rendered = await renderReplaceScreen();
      await reachConfirm(rendered);
      await pressText(rendered, 'Pay $100.00');
      expect(rendered.getByText('Not enough in your Card Balance')).toBeTruthy();

      mockAvailableSats = 450_000;
      await rendered.rerender(tree());
      await flushEffects();
      expect(rendered.getByText('Not enough in your Card Balance')).toBeTruthy();

      mockAvailableSats = 600_000;
      await rendered.rerender(tree());
      await flushEffects();
      expect(rendered.queryByText('Not enough in your Card Balance')).toBeNull();
    });

    /** The balance is read again every so often, also while the payment is out. */
    it('offers to add funds when the balance moved while the refused payment was out', async () => {
      let refuse: (outcome: string) => void = () => undefined;
      mockPayReplacement.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            refuse = resolve;
          }),
      );

      const rendered = await renderReplaceScreen();
      await reachConfirm(rendered);
      await pressText(rendered, 'Pay $100.00');
      mockAvailableSats = 450_000;
      await rendered.rerender(
        <ContextForScreen>
          <ReplaceCardScreen />
        </ContextForScreen>,
      );
      await act(async () => refuse('shortOfBalance'));

      expect(rendered.getByText('Not enough in your Card Balance')).toBeTruthy();
      expect(rendered.getByText('Add funds')).toBeTruthy();
    });

    it('holds the payment once blink-card found it short and the app reads it short', async () => {
      mockPayReplacement.mockResolvedValueOnce('shortOfBalance');

      const rendered = await renderReplaceScreen();
      await reachConfirm(rendered);
      await pressText(rendered, 'Pay $100.00');
      mockAvailableSats = 99_999;
      await goBack();
      await pressText(rendered, 'Continue');

      expect(rendered.getByText('Not enough in your Card Balance')).toBeTruthy();

      await pressText(rendered, 'Pay $100.00');

      expect(mockPayReplacement).toHaveBeenCalledTimes(1);
    });

    /** A payment that didn't go through may have been charged: paying again never
     *  charges twice, so the balance read after it doesn't hold it. */
    it("pays a request kept from a payment that didn't go through, read short since", async () => {
      mockPayReplacement.mockResolvedValueOnce('notPaid');

      const rendered = await renderReplaceScreen();
      await reachConfirm(rendered);
      await pressText(rendered, 'Pay $100.00');
      mockAvailableSats = 99_999;
      await goBack();
      await pressText(rendered, 'Continue');

      expect(rendered.queryByText('Not enough in your Card Balance')).toBeNull();

      await pressText(rendered, 'Pay $100.00');

      expect(mockCardReplace).toHaveBeenCalledTimes(1);
      expect(mockPayReplacement).toHaveBeenNthCalledWith(2, 'r-1');
    });
  });

  /** blink-card never charges twice for one request, so a payment that didn't go
   *  through, or whose answer was lost, is paid again on the same request. */
  it("pays the same request again after a payment that didn't go through", async () => {
    mockPayReplacement.mockResolvedValueOnce('notPaid');

    const rendered = await renderReplaceScreen();
    await reachConfirm(rendered);
    await pressText(rendered, 'Pay $100.00');

    expect(mockReplace).not.toHaveBeenCalled();

    await pressText(rendered, 'Pay $100.00');

    expect(mockCardReplace).toHaveBeenCalledTimes(1);
    expect(mockPayReplacement).toHaveBeenNthCalledWith(2, 'r-1');
    expect(mockReplace).toHaveBeenCalledTimes(1);
  });

  /** Other choices go to blink-card as a new request. The replace hook cancels an
   *  unpaid open one first; one it can't cancel is refused, and nothing is paid. */
  it('asks blink-card again when the choices change, and pays nothing it refuses', async () => {
    mockPayReplacement.mockResolvedValueOnce('notPaid');

    const rendered = await renderReplaceScreen();
    await reachConfirm(rendered);
    await pressText(rendered, 'Pay $100.00');
    await goBack();
    await typeAddress(rendered, { line1: '34 Other Street', postalCode: '10001' });
    await pressText(rendered, 'Continue');
    mockCardReplace.mockResolvedValueOnce(ALREADY_REQUESTED);
    await pressText(rendered, 'Pay $100.00');

    expect(mockCardReplace).toHaveBeenCalledTimes(2);
    expect(mockCardReplace).toHaveBeenLastCalledWith(
      expect.objectContaining({
        shippingAddress: expect.objectContaining({ line1: '34 Other Street' }),
      }),
      expect.any(Function),
    );
    expect(mockPayReplacement).toHaveBeenCalledTimes(1);
  });

  it('pays the new request once the one left unpaid gives way to other choices', async () => {
    mockPayReplacement.mockResolvedValueOnce('notPaid');

    const rendered = await renderReplaceScreen();
    await reachConfirm(rendered);
    await pressText(rendered, 'Pay $100.00');
    await goBack();
    await typeAddress(rendered, { line1: '34 Other Street', postalCode: '10001' });
    await pressText(rendered, 'Continue');
    mockCardReplace.mockResolvedValueOnce({ outcome: 'requested', replacementId: 'r-2' });
    mockPayReplacement.mockResolvedValueOnce('notPaid');
    await pressText(rendered, 'Pay $100.00');

    expect(mockPayReplacement).toHaveBeenNthCalledWith(2, 'r-2');

    await pressText(rendered, 'Pay $100.00');

    expect(mockCardReplace).toHaveBeenCalledTimes(2);
    expect(mockPayReplacement).toHaveBeenNthCalledWith(3, 'r-2');
  });

  it('pays the request kept from a visit left before', async () => {
    mockPayReplacement.mockResolvedValueOnce('notPaid');

    const first = await renderReplaceScreen();
    await reachConfirm(first);
    await pressText(first, 'Pay $100.00');
    await first.unmount();

    const second = await renderReplaceScreen();
    await reachConfirm(second);
    await pressText(second, 'Pay $100.00');

    expect(mockCardReplace).toHaveBeenCalledTimes(1);
    expect(mockPayReplacement).toHaveBeenNthCalledWith(2, 'r-1');
  });

  it('asks for a new request after Rain refused the new card and the fee went back', async () => {
    mockPayReplacement.mockResolvedValueOnce('refunded');

    const rendered = await renderReplaceScreen();
    await reachConfirm(rendered);
    await pressText(rendered, 'Pay $100.00');

    expect(mockReplace).not.toHaveBeenCalled();

    mockCardReplace.mockResolvedValueOnce({ outcome: 'requested', replacementId: 'r-2' });
    await pressText(rendered, 'Pay $100.00');

    expect(mockCardReplace).toHaveBeenCalledTimes(2);
    expect(mockPayReplacement).toHaveBeenNthCalledWith(2, 'r-2');
  });

  it('asks for a new request when blink-card has none for the one kept', async () => {
    mockPayReplacement.mockResolvedValueOnce('notFound');

    const rendered = await renderReplaceScreen();
    await reachConfirm(rendered);
    await pressText(rendered, 'Pay $100.00');
    await pressText(rendered, 'Pay $100.00');

    expect(mockCardReplace).toHaveBeenCalledTimes(2);
  });

  /** The request waits unpaid, and the same choices get it back from blink-card. */
  it('pays nothing when the request lands after the screen is gone', async () => {
    let answer: (result: typeof REQUESTED) => void = () => {};
    mockCardReplace.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          answer = resolve;
        }),
    );

    const rendered = await renderReplaceScreen();
    await reachConfirm(rendered);
    await act(async () => {
      await fireEvent.press(rendered.getByText('Pay $100.00'));
    });
    await rendered.unmount();
    await act(async () => answer(REQUESTED));

    expect(mockPayReplacement).not.toHaveBeenCalled();
  });

  it("leaves the screen alone when the payment lands after it's gone", async () => {
    let finish: (outcome: string) => void = () => {};
    mockPayReplacement.mockImplementationOnce(
      () =>
        new Promise<string>((resolve) => {
          finish = resolve;
        }),
    );

    const rendered = await renderReplaceScreen();
    await reachConfirm(rendered, 'Lost card');
    await act(async () => {
      await fireEvent.press(rendered.getByText('Pay $100.00'));
    });
    await rendered.unmount();
    await act(async () => finish('paid'));

    expect(mockReplace).not.toHaveBeenCalled();
  });
});

/** A request that may have gone, or one already open, keeps the lock until it's known:
 *  only blink-card's refusal, or a payment that ends the request, gives it back. */
/** A virtual card's request, asked for while another screen opens over the replacement. */
describe('ReplaceCardScreen with a virtual card covered while its request is out', () => {
  beforeEach(resetMocks);

  afterEach(async () => {
    await flushEffects();
  });

  it('shows the request done once the replacement is in front again', async () => {
    mockUseCardData.mockReturnValue({
      card: { ...VIRTUAL_CARD, status: 'ACTIVE' },
      cards: [{ ...VIRTUAL_CARD, status: 'ACTIVE' }],
      loading: false,
      refetch: mockRefetchCards,
    });
    let answerRequest: (value: unknown) => void = () => undefined;
    mockCardReplace.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          answerRequest = resolve;
        }),
    );
    const rendered = await renderReplaceScreen();
    await pressText(rendered, 'Damaged card');
    await pressText(rendered, 'Continue');
    await pressText(rendered, 'Submit request');

    await leaveForAnotherScreen();
    await act(async () => answerRequest(REQUESTED));
    expect(mockReplace).not.toHaveBeenCalled();
    await comeBackFromAnotherScreen();

    expect(mockReplace).toHaveBeenCalledTimes(1);
    expect(mockReplace).toHaveBeenCalledWith('cardStatusScreen', expect.anything());
  });
});

describe('ReplaceCardScreen after a request that did not go through', () => {
  beforeEach(resetMocks);

  afterEach(async () => {
    await flushEffects();
  });

  /** Back from Confirm to the first step, then Damaged. */
  const reportDamaged = async (rendered: Rendered) => {
    await goBack();
    await goBack();
    await pressText(rendered, 'Damaged card');
    await pressText(rendered, 'Continue');
  };

  /** Lost, the request, then Back to the first step and Damaged. */
  const reportDamagedAfterLostRequest = async (cardId: string) => {
    mockRouteCardId = cardId;
    const rendered = await renderReplaceScreen();
    await reachConfirm(rendered, 'Lost card');
    expect(mockCardStatus).toBe('LOCKED');
    await pressText(rendered, 'Pay $100.00');
    expect(mockCardReplace).toHaveBeenCalledTimes(1);
    await reportDamaged(rendered);
    return rendered;
  };

  it.each([
    ['whose answer was lost', UNKNOWN],
    ['refused as one already open', ALREADY_REQUESTED],
  ])('keeps the lock with a request %s, through Back and Damaged', async (_name, result) => {
    mockCardReplace.mockResolvedValueOnce(result);

    const rendered = await reportDamagedAfterLostRequest(`card-request-${result.outcome}`);

    expect(mockUnlockCard).not.toHaveBeenCalled();
    expect(mockCardStatus).toBe('LOCKED');
    expect(mockPayReplacement).not.toHaveBeenCalled();
    expect(rendered.getByText('Delivery options')).toBeTruthy();
  });

  it('warns the card stays locked after a request whose answer was lost', async () => {
    mockRouteCardId = 'card-request-lost-warning';
    mockCardReplace.mockResolvedValueOnce(UNKNOWN);
    const rendered = await renderReplaceScreen();
    await reachConfirm(rendered, 'Lost card');

    await pressText(rendered, 'Pay $100.00');

    expect(mockReplace).not.toHaveBeenCalled();
    expect(toastShow).toHaveBeenCalledWith(
      expect.objectContaining({
        message:
          'Your card was locked but the replacement failed. Please contact support for assistance.',
      }),
    );
  });

  it('gives the lock back to the flow once blink-card refuses the request, so Damaged undoes it', async () => {
    mockCardReplace.mockResolvedValueOnce(FAILED);

    await reportDamagedAfterLostRequest('card-request-refused');

    expect(mockUnlockCard).toHaveBeenCalledTimes(1);
    expect(mockCardStatus).toBe('ACTIVE');
  });

  /** A first request whose answer was lost, then a second one refused. */
  it('keeps the lock with an earlier request that may have gone when a later one is refused', async () => {
    mockRouteCardId = 'card-lost-then-refused';
    mockCardReplace.mockResolvedValueOnce(UNKNOWN).mockResolvedValueOnce(FAILED);
    const rendered = await renderReplaceScreen();
    await reachConfirm(rendered, 'Lost card');
    await pressText(rendered, 'Pay $100.00');
    await pressText(rendered, 'Pay $100.00');
    expect(mockCardReplace).toHaveBeenCalledTimes(2);

    await reportDamaged(rendered);

    expect(mockUnlockCard).not.toHaveBeenCalled();
    expect(mockCardStatus).toBe('LOCKED');
  });

  /** The request went, and its payment answered. */
  it.each([
    ['ends it with the fee back', 'refunded'],
    ['finds no such request', 'notFound'],
  ])(
    'gives the lock back to the flow once a payment %s, so Damaged undoes it',
    async (_name, paid) => {
      mockPayReplacement.mockResolvedValueOnce(paid);

      await reportDamagedAfterLostRequest(`card-payment-${paid}`);

      expect(mockPayReplacement).toHaveBeenCalledWith('r-1');
      expect(mockUnlockCard).toHaveBeenCalledTimes(1);
      expect(mockCardStatus).toBe('ACTIVE');
    },
  );

  /** The request went, and its payment may have been charged or waits for funds. */
  it.each([
    ["didn't go through", 'notPaid'],
    ['finds the balance short', 'shortOfBalance'],
  ])('keeps the lock with a request whose payment %s', async (_name, paid) => {
    mockPayReplacement.mockResolvedValueOnce(paid);

    await reportDamagedAfterLostRequest(`card-payment-${paid}`);

    expect(mockUnlockCard).not.toHaveBeenCalled();
    expect(mockCardStatus).toBe('LOCKED');
  });

  /** The kept request is paid again on the next tap, and that payment ends it. */
  it.each([
    ['ends it with the fee back', 'refunded'],
    ['finds no such request', 'notFound'],
  ])(
    'gives the lock back to the flow once a kept request paid again %s, so Damaged undoes it',
    async (_name, paid) => {
      mockRouteCardId = `card-kept-payment-${paid}`;
      mockPayReplacement.mockResolvedValueOnce('notPaid').mockResolvedValueOnce(paid);
      const rendered = await renderReplaceScreen();
      await reachConfirm(rendered, 'Lost card');
      await pressText(rendered, 'Pay $100.00');
      await pressText(rendered, 'Pay $100.00');
      expect(mockCardReplace).toHaveBeenCalledTimes(1);
      expect(mockPayReplacement).toHaveBeenCalledTimes(2);

      await reportDamaged(rendered);

      expect(mockUnlockCard).toHaveBeenCalledTimes(1);
      expect(mockCardStatus).toBe('ACTIVE');
    },
  );

  /** The member unfroze the card while a request was kept unpaid, reported it lost
   *  again, and paid the kept request once more. */
  it('hands the lock of a card taken over since to the kept request as it is paid again', async () => {
    mockRouteCardId = 'card-kept-after-take-over';
    mockPayReplacement.mockResolvedValueOnce('notPaid').mockResolvedValueOnce('notPaid');
    const first = await renderReplaceScreen();
    await reachConfirm(first, 'Lost card');
    await pressText(first, 'Pay $100.00');
    await first.unmount();
    forgetFlowLock(mockRouteCardId);
    mockCardStatus = 'ACTIVE';

    const second = await renderReplaceScreen();
    await reachConfirm(second, 'Lost card');
    expect(mockCardStatus).toBe('LOCKED');
    await pressText(second, 'Pay $100.00');
    expect(mockCardReplace).toHaveBeenCalledTimes(1);
    expect(mockPayReplacement).toHaveBeenCalledTimes(2);
    await reportDamaged(second);

    expect(mockUnlockCard).not.toHaveBeenCalled();
    expect(mockCardStatus).toBe('LOCKED');
  });

  /** A first visit's payment answers once the member asked for another request on a new
   *  visit. */
  it("keeps the lock with a newer request when an older one's payment ends it late", async () => {
    mockRouteCardId = 'card-older-payment-ends-late';
    let refundOlder: () => void = () => undefined;
    mockPayReplacement
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            refundOlder = () => resolve('refunded');
          }),
      )
      .mockResolvedValueOnce('notPaid');
    mockCardReplace
      .mockResolvedValueOnce(REQUESTED)
      .mockResolvedValueOnce({ outcome: 'requested', replacementId: 'r-2' });
    const first = await renderReplaceScreen();
    await reachConfirm(first, 'Lost card');
    await pressText(first, 'Pay $100.00');
    await first.unmount();
    const second = await renderReplaceScreen();
    await pressText(second, 'Lost card');
    await pressText(second, 'Continue');
    await typeAddress(second, { line1: '7 Calle Ñandú', postalCode: '10002' });
    await pressText(second, 'Continue');
    await pressText(second, 'Pay $100.00');
    expect(mockPayReplacement).toHaveBeenLastCalledWith('r-2');

    await act(async () => refundOlder());
    await reportDamaged(second);

    expect(mockUnlockCard).not.toHaveBeenCalled();
    expect(mockCardStatus).toBe('LOCKED');
  });
});
