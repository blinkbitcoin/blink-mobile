import { loadLocale } from '@app/i18n/i18n-util.sync';
import { CardSettingsScreen } from '@app/screens/card-screen/card-settings-screen';
import { act, fireEvent, render } from '@testing-library/react-native';
import type React from 'react';
import { Alert, Linking } from 'react-native';
import { flushEffects } from '../../../../__tests__/helpers/flush-effects';
import { ContextForScreen } from '../../../../__tests__/screens/helper';

jest.mock('react-native-reanimated', () => {
  const RNView = jest.requireActual<typeof import('react-native')>('react-native').View;
  return {
    __esModule: true,
    // The official mock first, so whatever gesture-handler 3 calls into
    // Reanimated is there; this spec's own entries below still win.
    ...jest.requireActual('react-native-reanimated/mock'),
    default: {
      ...jest.requireActual('react-native-reanimated/mock').default,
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
    feedbackEmailAddress: 'support@blink.sv',
    cardTermsAndConditionsUrl: 'https://www.blink.sv/en/terms-conditions',
    cardPrivacyPolicyUrl: 'https://www.blink.sv/en/privacy-policy',
  }),
}));

let mockIsIos = false;
jest.mock('@app/utils/helper', () => ({
  get isIos() {
    return mockIsIos;
  },
}));

jest.mock('react-native/Libraries/Linking/Linking', () => ({
  __esModule: true,
  default: {
    openURL: jest.fn(),
    addEventListener: jest.fn(() => ({ remove: jest.fn() })),
    getInitialURL: jest.fn(() => Promise.resolve(null)),
  },
}));

const mockInAppBrowserOpen = jest.fn();
jest.mock('react-native-inappbrowser-reborn', () => ({
  __esModule: true,
  default: { open: (...args: readonly unknown[]) => mockInAppBrowserOpen(...args) },
}));

const mockToggleCategory = jest.fn();
const mockIsCategoryEnabled = jest.fn((category: string) => category === 'Payments');
const mockCloseCard = jest.fn();
let mockCloseCardAccountReturn = {
  closeCard: mockCloseCard,
  loading: false,
  hasPendingTransactions: false,
  hasPositiveBalance: false,
  balanceDisplay: '',
};
const defaultCardData = {
  card: { id: 'card-123', lastFour: '1234', cardType: 'PHYSICAL' } as
    | { id: string; lastFour: string; cardType: string }
    | undefined,
  hasPhysicalCard: false,
  loading: false,
};
let mockCardData = defaultCardData;
jest.mock('@app/hooks/use-card-data', () => ({
  useCardData: () => mockCardData,
}));

jest.mock('@app/screens/card-screen/card-settings-screen/hooks', () => ({
  NotificationCategory: {
    Payments: 'Payments',
    Marketing: 'Marketing',
  },
  useNotificationToggle: () => ({
    isCategoryEnabled: mockIsCategoryEnabled,
    toggleCategory: mockToggleCategory,
  }),
  useCloseCardAccount: () => mockCloseCardAccountReturn,
}));

// The screen's contract with the close modal is the props it hands over: record what each
// render passes, then render the real modal with them.
const mockCloseCardModal = jest.fn();
jest.mock('@app/screens/card-screen/card-settings-screen/close-card-modal', () => {
  const actual = jest.requireActual(
    '@app/screens/card-screen/card-settings-screen/close-card-modal',
  );
  return {
    CloseCardModal: (props: Record<string, unknown>) => {
      mockCloseCardModal(props);
      return jest.requireActual('react').createElement(actual.CloseCardModal, props);
    },
  };
});

/** The props of the most recent CloseCardModal render. */
const closeCardModal = () => {
  expect(mockCloseCardModal).toHaveBeenCalled();
  return { props: mockCloseCardModal.mock.lastCall?.[0] };
};

const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => {
  const actualNav = jest.requireActual('@react-navigation/native');
  return {
    ...actualNav,
    useNavigation: () => ({
      navigate: mockNavigate,
    }),
  };
});

/** The Danger zone starts closed, so its row is reached through the toggle. */
const pressDangerZone = async (getByRole: Awaited<ReturnType<typeof render>>['getByRole']) => {
  await act(async () => {
    await fireEvent.press(getByRole('button', { name: 'Danger zone' }));
  });
};

describe('CardSettingsScreen', () => {
  beforeEach(() => {
    loadLocale('en');
    jest.clearAllMocks();
    mockNavigate.mockClear();
    mockIsIos = false;
    mockCardData = defaultCardData;
    mockCloseCardAccountReturn = {
      closeCard: mockCloseCard,
      loading: false,
      hasPendingTransactions: false,
      hasPositiveBalance: false,
      balanceDisplay: '',
    };
  });

  // The Switch and the ~300ms close-account modal animations run on real
  // timers; their Animated updates land after the synchronous test body
  // returns. Wait them out inside act() so they neither warn nor leak into the
  // next test.
  afterEach(async () => {
    await act(async () => {
      await new Promise<void>((resolve) => {
        setTimeout(resolve, 400);
      });
    });
    await flushEffects();
    await flushEffects();
  });

  describe('rendering', () => {
    it('renders without crashing', async () => {
      const { toJSON } = await render(
        <ContextForScreen>
          <CardSettingsScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      expect(toJSON()).toBeTruthy();
    });

    it('displays account information section title', async () => {
      const { getByText } = await render(
        <ContextForScreen>
          <CardSettingsScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      expect(getByText('Account Information')).toBeTruthy();
    });

    it('displays personal details row', async () => {
      const { getByText } = await render(
        <ContextForScreen>
          <CardSettingsScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      expect(getByText('Personal Details')).toBeTruthy();
    });

    it('displays change pin row', async () => {
      const { getByText } = await render(
        <ContextForScreen>
          <CardSettingsScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      expect(getByText('Change PIN')).toBeTruthy();
    });
  });

  describe('notifications section', () => {
    it('displays notifications section title', async () => {
      const { getByText } = await render(
        <ContextForScreen>
          <CardSettingsScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      expect(getByText('Notifications')).toBeTruthy();
    });

    it('displays transaction alerts switch', async () => {
      const { getByText } = await render(
        <ContextForScreen>
          <CardSettingsScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      expect(getByText('Transaction alerts')).toBeTruthy();
      expect(getByText('Get notified for all transactions')).toBeTruthy();
    });

    it('displays marketing updates switch', async () => {
      const { getByText } = await render(
        <ContextForScreen>
          <CardSettingsScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      expect(getByText('Marketing updates')).toBeTruthy();
      expect(getByText('Product updates and offers')).toBeTruthy();
    });
  });

  describe('card management section', () => {
    it('displays card management section title', async () => {
      const { getByText } = await render(
        <ContextForScreen>
          <CardSettingsScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      expect(getByText('Card management')).toBeTruthy();
    });

    it('displays order physical card row', async () => {
      const { getByText } = await render(
        <ContextForScreen>
          <CardSettingsScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      expect(getByText('Order physical card')).toBeTruthy();
    });

    it('displays add to google pay row', async () => {
      const { getByText } = await render(
        <ContextForScreen>
          <CardSettingsScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      expect(getByText('Add to Google Pay')).toBeTruthy();
    });

    it('displays replace card row', async () => {
      const { getByText } = await render(
        <ContextForScreen>
          <CardSettingsScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      expect(getByText('Replace card')).toBeTruthy();
    });
  });

  describe('support section', () => {
    it('displays support section title', async () => {
      const { getByText } = await render(
        <ContextForScreen>
          <CardSettingsScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      expect(getByText('Support')).toBeTruthy();
    });

    it('displays contact support row with email', async () => {
      const { getByText } = await render(
        <ContextForScreen>
          <CardSettingsScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      expect(getByText('Contact Support')).toBeTruthy();
      expect(getByText('support@blink.sv')).toBeTruthy();
    });
  });

  describe('account section', () => {
    it('displays account section title', async () => {
      const { getByText } = await render(
        <ContextForScreen>
          <CardSettingsScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      expect(getByText('Account')).toBeTruthy();
    });

    it('displays terms and conditions row', async () => {
      const { getByText } = await render(
        <ContextForScreen>
          <CardSettingsScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      expect(getByText('Card Terms & Conditions')).toBeTruthy();
    });

    it('displays privacy policy row', async () => {
      const { getByText } = await render(
        <ContextForScreen>
          <CardSettingsScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      expect(getByText('Card Privacy Policy')).toBeTruthy();
    });
  });

  describe('danger zone section', () => {
    it('starts closed, with only its toggle shown', async () => {
      const { getByRole, queryByText } = await render(
        <ContextForScreen>
          <CardSettingsScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      expect(getByRole('button', { name: 'Danger zone' }).props.accessibilityState).toEqual({
        expanded: false,
      });
      expect(queryByText('Close card account')).toBeNull();
    });

    it('opens on a tap, showing Close card account under its title', async () => {
      const { getByRole, getAllByText, getByText } = await render(
        <ContextForScreen>
          <CardSettingsScreen />
        </ContextForScreen>,
      );

      await flushEffects();
      await pressDangerZone(getByRole);

      expect(getByRole('button', { name: 'Danger zone' }).props.accessibilityState).toEqual({
        expanded: true,
      });
      expect(getAllByText('Danger zone')).toHaveLength(2);
      expect(getByText('Close card account')).toBeTruthy();
      expect(getByText('Permanently close your Blink Card')).toBeTruthy();
    });

    it('closes again on a second tap', async () => {
      const { getByRole, queryByText } = await render(
        <ContextForScreen>
          <CardSettingsScreen />
        </ContextForScreen>,
      );

      await flushEffects();
      await pressDangerZone(getByRole);
      await pressDangerZone(getByRole);

      expect(getByRole('button', { name: 'Danger zone' }).props.accessibilityState).toEqual({
        expanded: false,
      });
      expect(queryByText('Close card account')).toBeNull();
    });
  });

  describe('interactions', () => {
    it('allows pressing personal details row and navigates', async () => {
      const { getByText } = await render(
        <ContextForScreen>
          <CardSettingsScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      const row = getByText('Personal Details');
      await act(async () => {
        await fireEvent.press(row);
      });

      expect(mockNavigate).toHaveBeenCalledWith('cardPersonalDetailsScreen');
    });

    it('allows pressing change pin row and navigates', async () => {
      const { getByText } = await render(
        <ContextForScreen>
          <CardSettingsScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      const row = getByText('Change PIN');
      await act(async () => {
        await fireEvent.press(row);
      });

      expect(mockNavigate).toHaveBeenCalledWith('cardChangePinScreen');
    });

    it('allows pressing order physical card row', async () => {
      const { getByText } = await render(
        <ContextForScreen>
          <CardSettingsScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      const row = getByText('Order physical card');
      await act(async () => {
        await fireEvent.press(row);
      });

      expect(mockNavigate).toHaveBeenCalledWith('orderCardScreen');
    });

    it('allows pressing add to mobile wallet row and navigates', async () => {
      const { getByText } = await render(
        <ContextForScreen>
          <CardSettingsScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      const row = getByText('Add to Google Pay');
      await act(async () => {
        await fireEvent.press(row);
      });

      expect(mockNavigate).toHaveBeenCalledWith('cardAddToMobileWalletScreen', {
        lastFour: '1234',
        cardId: 'card-123',
      });
    });

    it('allows pressing replace card row', async () => {
      const { getByText } = await render(
        <ContextForScreen>
          <CardSettingsScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      const row = getByText('Replace card');
      await act(async () => {
        await fireEvent.press(row);
      });

      expect(mockNavigate).toHaveBeenCalledWith('replaceCardScreen', {
        cardId: 'card-123',
      });
    });

    it('allows pressing contact support row and opens mailto', async () => {
      const { getByText } = await render(
        <ContextForScreen>
          <CardSettingsScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      const row = getByText('Contact Support');
      await act(async () => {
        await fireEvent.press(row);
      });

      expect(Linking.openURL).toHaveBeenCalledWith('mailto:support@blink.sv');
    });

    it('opens terms and conditions URL in InAppBrowser', async () => {
      const { getByText } = await render(
        <ContextForScreen>
          <CardSettingsScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      const row = getByText('Card Terms & Conditions');
      await act(async () => {
        await fireEvent.press(row);
      });

      expect(mockInAppBrowserOpen).toHaveBeenCalledWith('https://www.blink.sv/en/terms-conditions');
    });

    it('opens privacy policy URL in InAppBrowser', async () => {
      const { getByText } = await render(
        <ContextForScreen>
          <CardSettingsScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      const row = getByText('Card Privacy Policy');
      await act(async () => {
        await fireEvent.press(row);
      });

      expect(mockInAppBrowserOpen).toHaveBeenCalledWith('https://www.blink.sv/en/privacy-policy');
    });

    it('opens close modal directly when no blockers', async () => {
      const alertSpy = jest.spyOn(Alert, 'alert');

      const { getByRole, getByText } = await render(
        <ContextForScreen>
          <CardSettingsScreen />
        </ContextForScreen>,
      );

      await flushEffects();
      await pressDangerZone(getByRole);

      await act(async () => {
        await fireEvent.press(getByText('Close card account'));
      });

      expect(alertSpy).not.toHaveBeenCalled();
      expect(
        getByText(
          'This action is permanent. Your Blink Card will be canceled and cannot be reactivated.',
        ),
      ).toBeTruthy();

      alertSpy.mockRestore();
    });

    it('shows alert when there are pending transactions', async () => {
      mockCloseCardAccountReturn = {
        ...mockCloseCardAccountReturn,
        hasPendingTransactions: true,
      };
      const alertSpy = jest.spyOn(Alert, 'alert');

      const { getByRole, getByText } = await render(
        <ContextForScreen>
          <CardSettingsScreen />
        </ContextForScreen>,
      );

      await flushEffects();
      await pressDangerZone(getByRole);

      await act(async () => {
        await fireEvent.press(getByText('Close card account'));
      });

      expect(alertSpy).toHaveBeenCalledWith(
        'Warning',
        'You have pending transactions. Please wait until they are settled before closing your card.',
      );

      alertSpy.mockRestore();
    });

    it('shows balance warning alert when has positive balance', async () => {
      mockCloseCardAccountReturn = {
        ...mockCloseCardAccountReturn,
        hasPositiveBalance: true,
        balanceDisplay: '~$15.00',
      };
      const alertSpy = jest.spyOn(Alert, 'alert');

      const { getByRole, getByText } = await render(
        <ContextForScreen>
          <CardSettingsScreen />
        </ContextForScreen>,
      );

      await flushEffects();
      await pressDangerZone(getByRole);

      await act(async () => {
        await fireEvent.press(getByText('Close card account'));
      });

      expect(alertSpy).toHaveBeenCalledWith(
        'Warning',
        expect.stringContaining('~$15.00'),
        expect.any(Array),
      );

      alertSpy.mockRestore();
    });
  });

  describe('close card flow', () => {
    it('opens the close modal only once the balance warning is confirmed', async () => {
      mockCloseCardAccountReturn = {
        ...mockCloseCardAccountReturn,
        hasPositiveBalance: true,
        balanceDisplay: '~$15.00',
      };
      const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});

      const view = await render(
        <ContextForScreen>
          <CardSettingsScreen />
        </ContextForScreen>,
      );

      await flushEffects();
      await pressDangerZone(view.getByRole);

      await act(async () => {
        await fireEvent.press(view.getByText('Close card account'));
      });

      expect(closeCardModal().props.isVisible).toBe(false);
      const [title, , buttons] = alertSpy.mock.calls[0];
      expect(title).toBe('Warning');
      expect(buttons).toEqual([{ text: 'Cancel' }, { text: 'Yes', onPress: expect.any(Function) }]);

      await act(async () => {
        buttons?.[1].onPress?.();
      });

      expect(closeCardModal().props.isVisible).toBe(true);

      alertSpy.mockRestore();
    });

    it('hands the modal the close action and loading state, and hides it on cancel', async () => {
      mockCloseCardAccountReturn = { ...mockCloseCardAccountReturn, loading: true };

      const view = await render(
        <ContextForScreen>
          <CardSettingsScreen />
        </ContextForScreen>,
      );

      await flushEffects();
      await pressDangerZone(view.getByRole);

      await act(async () => {
        await fireEvent.press(view.getByText('Close card account'));
      });

      const modal = closeCardModal();
      expect(modal.props.isVisible).toBe(true);
      expect(modal.props.onCloseCard).toBe(mockCloseCard);
      expect(modal.props.loading).toBe(true);

      await act(async () => {
        modal.props.onClose();
      });

      expect(closeCardModal().props.isVisible).toBe(false);
      expect(mockCloseCard).not.toHaveBeenCalled();
    });
  });

  describe('card variations', () => {
    it('offers Apple Wallet on iOS', async () => {
      mockIsIos = true;

      const { getByText, queryByText } = await render(
        <ContextForScreen>
          <CardSettingsScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      expect(getByText('Add to Apple Wallet')).toBeTruthy();
      expect(queryByText('Add to Google Pay')).toBeNull();
    });

    it('hides the order physical card row once a physical card exists', async () => {
      mockCardData = { ...defaultCardData, hasPhysicalCard: true };

      const { getByText, queryByText } = await render(
        <ContextForScreen>
          <CardSettingsScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      expect(queryByText('Order physical card')).toBeNull();
      expect(getByText('Replace card')).toBeTruthy();
    });

    it('passes an empty last four to the wallet screen and ignores replace without a card', async () => {
      mockCardData = { ...defaultCardData, card: undefined };

      const { getByText } = await render(
        <ContextForScreen>
          <CardSettingsScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      await act(async () => {
        await fireEvent.press(getByText('Replace card'));
      });
      expect(mockNavigate).not.toHaveBeenCalled();

      await act(async () => {
        await fireEvent.press(getByText('Add to Google Pay'));
      });
      expect(mockNavigate).toHaveBeenCalledWith('cardAddToMobileWalletScreen', {
        lastFour: '',
        cardId: '',
      });
    });
  });

  describe('switch interactions', () => {
    it('calls toggleCategory with Payments when transaction alerts switch is pressed', async () => {
      const { getAllByRole } = await render(
        <ContextForScreen>
          <CardSettingsScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      const switches = getAllByRole('switch');
      expect(switches[0].props.accessibilityState.checked).toBe(true);

      await act(async () => {
        await fireEvent(switches[0], 'pressIn');
      });

      expect(mockToggleCategory).toHaveBeenCalledWith('Payments', false);
    });

    it('calls toggleCategory with Marketing when marketing updates switch is pressed', async () => {
      const { getAllByRole } = await render(
        <ContextForScreen>
          <CardSettingsScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      const switches = getAllByRole('switch');
      expect(switches[1].props.accessibilityState.checked).toBe(false);

      await act(async () => {
        await fireEvent(switches[1], 'pressIn');
      });

      expect(mockToggleCategory).toHaveBeenCalledWith('Marketing', true);
    });
  });

  describe('complete user flow', () => {
    it('displays all screen sections', async () => {
      const { getByText } = await render(
        <ContextForScreen>
          <CardSettingsScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      expect(getByText('Account Information')).toBeTruthy();
      expect(getByText('Notifications')).toBeTruthy();
      expect(getByText('Card management')).toBeTruthy();
      expect(getByText('Support')).toBeTruthy();
      expect(getByText('Account')).toBeTruthy();
      expect(getByText('Danger zone')).toBeTruthy();
    });

    it('user can navigate through all settings', async () => {
      const { getByText } = await render(
        <ContextForScreen>
          <CardSettingsScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      await act(async () => {
        await fireEvent.press(getByText('Personal Details'));
      });

      await act(async () => {
        await fireEvent.press(getByText('Order physical card'));
      });

      await act(async () => {
        await fireEvent.press(getByText('Contact Support'));
      });

      expect(mockNavigate).toHaveBeenCalledWith('cardPersonalDetailsScreen');
      expect(mockNavigate).toHaveBeenCalledWith('orderCardScreen');
      expect(Linking.openURL).toHaveBeenCalledWith('mailto:support@blink.sv');
    });
  });
});
