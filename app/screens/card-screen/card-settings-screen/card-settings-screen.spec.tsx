import { loadLocale } from '@app/i18n/i18n-util.sync';
import { CardSettingsScreen } from '@app/screens/card-screen/card-settings-screen';
import { CloseCardBlock } from '@app/screens/card-screen/card-settings-screen/hooks/use-close-card-account';
import { it } from '@jest/globals';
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
const mockShowCloseBlock = jest.fn();
type CloseCardAccountReturn = {
  closeCard: jest.Mock;
  loading: boolean;
  closeBlock: CloseCardBlock | undefined;
  showCloseBlock: jest.Mock;
};
const closeCardAccountClear: CloseCardAccountReturn = {
  closeCard: mockCloseCard,
  loading: false,
  closeBlock: undefined,
  showCloseBlock: mockShowCloseBlock,
};
const defaultCardData = {
  card: { id: 'card-123', lastFour: '1234', cardType: 'PHYSICAL' } as
    | { id: string; lastFour: string; cardType: string }
    | undefined,
  hasPhysicalCard: false,
  loading: false,
};
let mockCardData = defaultCardData;
let mockCloseCardAccountReturn = closeCardAccountClear;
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
    mockCloseCardAccountReturn = closeCardAccountClear;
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
      const { getByLabelText, getByText } = await render(
        <ContextForScreen>
          <CardSettingsScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      expect(getByLabelText('Transaction alerts')).toBeTruthy();
      expect(getByText('Get notified for all transactions')).toBeTruthy();
    });

    it('displays marketing updates switch', async () => {
      const { getByLabelText, getByText } = await render(
        <ContextForScreen>
          <CardSettingsScreen />
        </ContextForScreen>,
      );

      await flushEffects();

      expect(getByLabelText('Marketing updates')).toBeTruthy();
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
      expect(mockShowCloseBlock).not.toHaveBeenCalled();
      expect(
        getByText(
          'This action is permanent. Your Blink Card will be canceled and cannot be reactivated.',
        ),
      ).toBeTruthy();

      alertSpy.mockRestore();
    });

    it.each([
      CloseCardBlock.BalanceUnknown,
      CloseCardBlock.PendingTransactions,
      CloseCardBlock.PositiveBalance,
      CloseCardBlock.NegativeBalance,
    ])('tells why the card cannot close, and opens no modal, when %s', async (block) => {
      mockCloseCardAccountReturn = { ...closeCardAccountClear, closeBlock: block };

      const { getByRole, getByText, queryByText } = await render(
        <ContextForScreen>
          <CardSettingsScreen />
        </ContextForScreen>,
      );

      await flushEffects();
      await pressDangerZone(getByRole);

      await act(async () => {
        await fireEvent.press(getByText('Close card account'));
      });

      expect(mockShowCloseBlock).toHaveBeenCalledWith(block);
      expect(
        queryByText(
          'This action is permanent. Your Blink Card will be canceled and cannot be reactivated.',
        ),
      ).toBeNull();
    });
  });

  describe('close card flow', () => {
    it('keeps the close modal shut while the balance holds the card, with no prompt to go on', async () => {
      mockCloseCardAccountReturn = {
        ...closeCardAccountClear,
        closeBlock: CloseCardBlock.PositiveBalance,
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

      expect(mockShowCloseBlock).toHaveBeenCalledWith(CloseCardBlock.PositiveBalance);
      expect(closeCardModal().props.isVisible).toBe(false);
      // The screen asks nothing itself: the hook's alert says why, with no way past it
      expect(alertSpy).not.toHaveBeenCalled();

      alertSpy.mockRestore();
    });

    it('hands the modal the close action and loading state, and hides it on cancel', async () => {
      mockCloseCardAccountReturn = { ...closeCardAccountClear, loading: true };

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
