import { CardStatus, CardType } from '@app/graphql/generated';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import { CardDetailsScreen } from '@app/screens/card-screen/card-details-screen';
import { act, fireEvent, render } from '@testing-library/react-native';
import { ContextForScreen } from '../../../__tests__/screens/helper';

jest.mock('@react-native-community/blur', () => ({
  BlurView: 'BlurView',
}));

jest.mock('react-native-linear-gradient', () => ({
  LinearGradient: 'LinearGradient',
}));

const mockGoBack = jest.fn();
const mockSetOptions = jest.fn();
const mockNavigate = jest.fn();
const mockPush = jest.fn();
const mockDispatch = jest.fn();
jest.mock('@react-navigation/native', () => {
  const actualNav = jest.requireActual('@react-navigation/native');
  return {
    ...actualNav,
    useNavigation: () => ({
      goBack: mockGoBack,
      setOptions: mockSetOptions,
      navigate: mockNavigate,
      push: mockPush,
      dispatch: mockDispatch,
      getState: () => ({ key: 'stack-key' }),
    }),
    useRoute: () => ({ key: 'card-details-route-key' }),
  };
});

/** The gate removes the screen by name rather than saying "back", so a result
 *  landing after something else was pushed cannot pop that instead. */
const expectGateBouncedTheScreen = () => {
  expect(mockDispatch).toHaveBeenCalledTimes(1);
  const [action] = mockDispatch.mock.calls[0];
  expect(action.source).toBe('card-details-route-key');
};

const mockCopyToClipboard = jest.fn();
const mockUseClipboard = jest.fn((_clearAfterMs?: number) => ({
  copyToClipboard: mockCopyToClipboard,
}));
jest.mock('@app/hooks/use-clipboard', () => ({
  useClipboard: (clearAfterMs?: number) => mockUseClipboard(clearAfterMs),
}));

const mockIsSensorAvailable = jest.fn();
const mockAuthenticate = jest.fn();
jest.mock('@app/utils/biometricAuthentication', () => ({
  __esModule: true,
  default: {
    isSensorAvailable: () => mockIsSensorAvailable(),
    authenticate: (...args: unknown[]) => mockAuthenticate(...args),
  },
}));

const mockReadIsPinEnabled = jest.fn();
const mockReadIsBiometricsEnabled = jest.fn();
jest.mock('@app/utils/storage/secureStorage', () => ({
  __esModule: true,
  default: {
    readIsPinEnabled: () => mockReadIsPinEnabled(),
    readIsBiometricsEnabled: () => mockReadIsBiometricsEnabled(),
    /** Read by the account registry the screen renders under. */
    getSessionProfiles: jest.fn().mockResolvedValue([]),
  },
}));

jest.mock('@app/utils/toast', () => ({
  toastShow: jest.fn(),
}));

import { toastShow } from '@app/utils/toast';

const mockUseCardData = jest.fn();
jest.mock('@app/screens/card-screen/hooks/use-card-data', () => ({
  useCardData: () => mockUseCardData(),
}));

type CardFixture = {
  id: string;
  lastFour: string;
  status: CardStatus;
  cardType: CardType;
  createdAt: string;
};

const activeCard: CardFixture = {
  id: 'card-1',
  lastFour: '4242',
  status: CardStatus.Active,
  cardType: CardType.Virtual,
  createdAt: '2025-04-23T12:00:00Z',
};

const lockedCard: CardFixture = {
  ...activeCard,
  status: CardStatus.Locked,
};

const defaultCardData = {
  card: activeCard,
  loading: false,
  error: undefined,
  refetch: jest.fn(),
};

const setupMocks = (overrides?: { cardData?: Partial<typeof defaultCardData> }) => {
  mockUseCardData.mockReturnValue({ ...defaultCardData, ...overrides?.cardData });
  /** Default arrangement: a biometrics user passing the prompt. The gate fails
   *  closed in every unauthenticated arrangement, so most cases need a pass. */
  mockReadIsPinEnabled.mockResolvedValue({ status: 'no' });
  mockReadIsBiometricsEnabled.mockResolvedValue({ status: 'yes' });
  mockIsSensorAvailable.mockResolvedValue(true);
  mockAuthenticate.mockImplementation(
    (_desc: string, onSuccess: () => void, _onFail: () => void) => {
      onSuccess();
    },
  );
};

describe('CardDetailsScreen', () => {
  beforeEach(() => {
    loadLocale('en');
    jest.clearAllMocks();
    jest.useFakeTimers();
    setupMocks();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  describe('local auth gate', () => {
    it('authenticates through the biometric prompt', async () => {
      const { getByText } = await render(
        <ContextForScreen>
          <CardDetailsScreen />
        </ContextForScreen>,
      );

      await act(async () => {});

      expect(mockAuthenticate).toHaveBeenCalledWith(
        'Authenticate to view card details',
        expect.any(Function),
        expect.any(Function),
      );
      expect(getByText('Card number')).toBeTruthy();
    });

    it('does not open when the sensor is unavailable; challenges the pin instead', async () => {
      /** The old gate's fail-open: a missing sensor rendered the card details with
       *  no challenge at all. */
      mockReadIsPinEnabled.mockResolvedValue({ status: 'yes' });
      mockIsSensorAvailable.mockResolvedValue(false);

      const { queryByText } = await render(
        <ContextForScreen>
          <CardDetailsScreen />
        </ContextForScreen>,
      );

      await act(async () => {});

      expect(queryByText('Card number')).toBeNull();
      expect(mockAuthenticate).not.toHaveBeenCalled();
      expect(mockPush).toHaveBeenCalledWith(
        'pin',
        expect.objectContaining({ screenPurpose: 'ChallengePin' }),
      );
    });

    it('falls back to the pin challenge on biometric failure', async () => {
      mockReadIsPinEnabled.mockResolvedValue({ status: 'yes' });
      mockAuthenticate.mockImplementation(
        (_desc: string, _onSuccess: () => void, onFail: () => void) => {
          onFail();
        },
      );

      await render(
        <ContextForScreen>
          <CardDetailsScreen />
        </ContextForScreen>,
      );

      await act(async () => {});

      expect(mockPush).toHaveBeenCalledWith(
        'pin',
        expect.objectContaining({ screenPurpose: 'ChallengePin' }),
      );
      expect(mockDispatch).not.toHaveBeenCalled();
    });

    it('explains and navigates back on biometric failure with no pin to fall back to', async () => {
      mockAuthenticate.mockImplementation(
        (_desc: string, _onSuccess: () => void, onFail: () => void) => {
          onFail();
        },
      );

      await render(
        <ContextForScreen>
          <CardDetailsScreen />
        </ContextForScreen>,
      );

      await act(async () => {});

      expect(toastShow).toHaveBeenCalled();
      expectGateBouncedTheScreen();
    });

    it('bounces silently when the pin challenge is declined', async () => {
      mockReadIsPinEnabled.mockResolvedValue({ status: 'yes' });
      mockIsSensorAvailable.mockResolvedValue(false);

      await render(
        <ContextForScreen>
          <CardDetailsScreen />
        </ContextForScreen>,
      );

      await act(async () => {});

      const challengeParams = mockPush.mock.calls.find(([routeName]) => routeName === 'pin')?.[1];
      await act(async () => challengeParams.onChallengeFailure());

      /** The user cancelled and knows why; setup advice here would mislead. */
      expect(toastShow).not.toHaveBeenCalled();
      expectGateBouncedTheScreen();
    });

    it('fails closed when no factor is configured at all', async () => {
      mockReadIsPinEnabled.mockResolvedValue({ status: 'no' });
      mockReadIsBiometricsEnabled.mockResolvedValue({ status: 'no' });

      const { queryByText } = await render(
        <ContextForScreen>
          <CardDetailsScreen />
        </ContextForScreen>,
      );

      await act(async () => {});

      expect(queryByText('Card number')).toBeNull();
      expect(mockAuthenticate).not.toHaveBeenCalled();
      expect(toastShow).toHaveBeenCalled();
      expectGateBouncedTheScreen();
    });
  });

  describe('loading state', () => {
    it('shows loading indicator when card is loading', async () => {
      setupMocks({ cardData: { loading: true, card: undefined } });

      const { toJSON } = await render(
        <ContextForScreen>
          <CardDetailsScreen />
        </ContextForScreen>,
      );

      await act(async () => {});

      expect(toJSON()).toBeTruthy();
    });
  });

  describe('card not found', () => {
    it('navigates back when no card', async () => {
      setupMocks({ cardData: { card: undefined, loading: false } });

      await render(
        <ContextForScreen>
          <CardDetailsScreen />
        </ContextForScreen>,
      );

      await act(async () => {});

      expect(mockGoBack).toHaveBeenCalled();
    });
  });

  describe('card data rendering', () => {
    it('renders masked card number', async () => {
      const { getAllByText } = await render(
        <ContextForScreen>
          <CardDetailsScreen />
        </ContextForScreen>,
      );

      await act(async () => {});

      expect(getAllByText('•••• •••• •••• 4242').length).toBeGreaterThanOrEqual(1);
    });

    it('displays placeholder for expiry date', async () => {
      const { getAllByText } = await render(
        <ContextForScreen>
          <CardDetailsScreen />
        </ContextForScreen>,
      );

      await act(async () => {});

      expect(getAllByText('—').length).toBeGreaterThanOrEqual(1);
    });

    it('displays placeholder for CVV', async () => {
      const { getAllByText } = await render(
        <ContextForScreen>
          <CardDetailsScreen />
        </ContextForScreen>,
      );

      await act(async () => {});

      expect(getAllByText('—').length).toBeGreaterThanOrEqual(1);
    });

    it('displays placeholder for cardholder name', async () => {
      const { getAllByText } = await render(
        <ContextForScreen>
          <CardDetailsScreen />
        </ContextForScreen>,
      );

      await act(async () => {});

      const placeholders = getAllByText('—');
      expect(placeholders.length).toBeGreaterThanOrEqual(2);
    });
  });

  describe('card information section', () => {
    it('displays card information title', async () => {
      const { getByText } = await render(
        <ContextForScreen>
          <CardDetailsScreen />
        </ContextForScreen>,
      );

      await act(async () => {});

      expect(getByText('Card information')).toBeTruthy();
    });

    it('displays formatted card type', async () => {
      const { getByText } = await render(
        <ContextForScreen>
          <CardDetailsScreen />
        </ContextForScreen>,
      );

      await act(async () => {});

      expect(getByText('Virtual Visa debit')).toBeTruthy();
    });

    it('displays physical card type', async () => {
      setupMocks({ cardData: { card: { ...activeCard, cardType: CardType.Physical } } });

      const { getByText } = await render(
        <ContextForScreen>
          <CardDetailsScreen />
        </ContextForScreen>,
      );

      await act(async () => {});

      expect(getByText('Physical Visa debit')).toBeTruthy();
    });

    it('displays active status', async () => {
      const { getByText } = await render(
        <ContextForScreen>
          <CardDetailsScreen />
        </ContextForScreen>,
      );

      await act(async () => {});

      expect(getByText('Active')).toBeTruthy();
    });

    it('displays frozen status for locked card', async () => {
      setupMocks({ cardData: { card: lockedCard } });

      const { getByText } = await render(
        <ContextForScreen>
          <CardDetailsScreen />
        </ContextForScreen>,
      );

      await act(async () => {});

      expect(getByText('Frozen')).toBeTruthy();
    });

    it('displays formatted issued date', async () => {
      const { getByText } = await render(
        <ContextForScreen>
          <CardDetailsScreen />
        </ContextForScreen>,
      );

      await act(async () => {});

      expect(getByText('April 23, 2025')).toBeTruthy();
    });

    it('displays network as Visa', async () => {
      const { getByText } = await render(
        <ContextForScreen>
          <CardDetailsScreen />
        </ContextForScreen>,
      );

      await act(async () => {});

      expect(getByText('Visa')).toBeTruthy();
    });
  });

  describe('warning section', () => {
    it('displays keep details safe warning', async () => {
      const { getByText } = await render(
        <ContextForScreen>
          <CardDetailsScreen />
        </ContextForScreen>,
      );

      await act(async () => {});

      expect(getByText('Keep your details safe')).toBeTruthy();
    });

    it('displays security warning text', async () => {
      const { getByText } = await render(
        <ContextForScreen>
          <CardDetailsScreen />
        </ContextForScreen>,
      );

      await act(async () => {});

      expect(
        getByText(
          'Never share your card details with anyone. Blink will never ask for your card information via email or phone.',
        ),
      ).toBeTruthy();
    });
  });

  describe('copy interactions', () => {
    it('copies lastFour when card number field is pressed', async () => {
      const { getByTestId } = await render(
        <ContextForScreen>
          <CardDetailsScreen />
        </ContextForScreen>,
      );

      await act(async () => {});

      await act(async () => {
        await fireEvent.press(getByTestId('card-number-field'));
      });

      expect(mockCopyToClipboard).toHaveBeenCalledWith(
        expect.objectContaining({
          content: '4242',
        }),
      );
    });

    it('initializes clipboard with 60s auto-clear', async () => {
      await render(
        <ContextForScreen>
          <CardDetailsScreen />
        </ContextForScreen>,
      );

      await act(async () => {});

      expect(mockUseClipboard).toHaveBeenCalledWith(60_000);
    });
  });

  describe('field labels', () => {
    it('displays all field labels', async () => {
      const { getByText } = await render(
        <ContextForScreen>
          <CardDetailsScreen />
        </ContextForScreen>,
      );

      await act(async () => {});

      expect(getByText('Card number')).toBeTruthy();
      expect(getByText('Expiry date')).toBeTruthy();
      expect(getByText('CVV')).toBeTruthy();
      expect(getByText('Cardholder name')).toBeTruthy();
    });
  });

  describe('info row labels', () => {
    it('displays all info row labels', async () => {
      const { getByText } = await render(
        <ContextForScreen>
          <CardDetailsScreen />
        </ContextForScreen>,
      );

      await act(async () => {});

      expect(getByText('Card type')).toBeTruthy();
      expect(getByText('Status')).toBeTruthy();
      expect(getByText('Issued')).toBeTruthy();
      expect(getByText('Network')).toBeTruthy();
    });
  });

  describe('header settings button', () => {
    it('sets headerRight option on mount', async () => {
      await render(
        <ContextForScreen>
          <CardDetailsScreen />
        </ContextForScreen>,
      );

      await act(async () => {});

      expect(mockSetOptions).toHaveBeenCalledWith(
        expect.objectContaining({
          headerRight: expect.any(Function),
        }),
      );
    });

    it('navigates to the card settings when the header button is pressed', async () => {
      await render(
        <ContextForScreen>
          <CardDetailsScreen />
        </ContextForScreen>,
      );

      await act(async () => {});

      const { headerRight } = mockSetOptions.mock.calls[0][0];
      const header = await render(<ContextForScreen>{headerRight()}</ContextForScreen>);
      // The settings icon is the only thing in the header button; the press reaches its touchable
      await fireEvent.press(header.getByTestId('icon-settings'));

      expect(mockNavigate).toHaveBeenCalledWith('cardSettingsScreen');
    });
  });

  describe('frozen card rendering', () => {
    it('renders frozen card overlay', async () => {
      setupMocks({ cardData: { card: lockedCard } });

      const { getByText } = await render(
        <ContextForScreen>
          <CardDetailsScreen />
        </ContextForScreen>,
      );

      await act(async () => {});

      expect(getByText('Card frozen')).toBeTruthy();
    });
  });
});
