import { CardStatus, CardType } from '@app/graphql/generated';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import { CardWalletOfferScreen } from '@app/screens/card-screen/activation/wallet-offer-screen';
import { WalletAddResult, WalletEligibility } from '@app/screens/card-screen/types';
import { it } from '@jest/globals';
import { act, fireEvent, render } from '@testing-library/react-native';
import React from 'react';

import { ContextForScreen } from '../../../../__tests__/screens/helper';

jest.mock('@react-native-community/blur', () => ({
  BlurView: 'BlurView',
}));

jest.mock('react-native-linear-gradient', () => ({
  LinearGradient: 'LinearGradient',
}));

/** Whether the offer is still in front: Skip takes the member on to the next step,
 *  which covers it. */
let mockIsOfferInFront = true;
jest.mock('@react-navigation/native', () => {
  const actual = jest.requireActual('@react-navigation/native');
  return {
    ...actual,
    useNavigation: () => {
      const navigation = actual.useNavigation();
      return { ...navigation, isFocused: () => mockIsOfferInFront };
    },
  };
});

type CardRow = { id: string; lastFour: string; cardType: CardType; status: CardStatus };
const physicalCard: CardRow = {
  id: 'card-physical',
  lastFour: '4242',
  cardType: CardType.Physical,
  status: CardStatus.Active,
};
/** The cards blink-card lists, read through the app's own card hook; undefined while
 *  the first read is under way. */
let mockCards: CardRow[] | undefined;
jest.mock('@app/graphql/generated', () => ({
  ...jest.requireActual('@app/graphql/generated'),
  useCardQuery: () => ({
    data: mockCards && {
      me: {
        id: 'user-1',
        defaultAccount: { id: 'acct-1', cards: mockCards, cardConsumerApplications: [] },
      },
    },
    loading: mockCards === undefined,
  }),
  useCardWalletAddConfirmMutation: () => [jest.fn()],
}));

const mockMoveOn = jest.fn();
jest.mock('@app/hooks/use-card-activation', () => ({
  useCardActivation: () => ({
    isPending: true,
    moveOn: (...args: readonly unknown[]) => mockMoveOn(...args),
  }),
}));

/** The wallet behind the app's own wallet hook, which the screen reads as it is. */
const mockCheckWalletEligibility = jest.fn();
const mockAddCardToWallet = jest.fn();
const mockConfirmCardInWallet = jest.fn();
jest.mock('@app/screens/card-screen/utils/wallet-provisioning', () => ({
  checkWalletEligibility: (...args: readonly unknown[]) => mockCheckWalletEligibility(...args),
  addCardToWallet: (...args: readonly unknown[]) => mockAddCardToWallet(...args),
  confirmCardInWallet: (...args: readonly unknown[]) => mockConfirmCardInWallet(...args),
}));

const RECHECK_MS = 3000;
const PENDING_HOLD_MS = 30_000;

const renderScreen = () => (
  <ContextForScreen>
    <CardWalletOfferScreen />
  </ContextForScreen>
);

describe('CardWalletOfferScreen with the wallet hook behind it', () => {
  beforeEach(() => {
    loadLocale('en');
    jest.clearAllMocks();
    jest.useFakeTimers();
    mockCards = undefined;
    mockIsOfferInFront = true;
    mockCheckWalletEligibility.mockResolvedValue(WalletEligibility.Pending);
    mockMoveOn.mockImplementation(() => {
      mockIsOfferInFront = false;
    });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  /** A slow first read of the cards, a press on Skip meanwhile, then a card Google is
   *  still provisioning: the member stays, and the card is watched. */
  it('holds Skip through a slow first card read, then watches a card Google is still provisioning', async () => {
    const screen = await render(renderScreen());
    await act(async () => {});

    await act(async () => {
      await fireEvent.press(screen.getByText('Skip for now'));
    });
    expect(mockMoveOn).not.toHaveBeenCalled();
    expect(mockCheckWalletEligibility).not.toHaveBeenCalled();

    mockCards = [physicalCard];
    await screen.rerender(renderScreen());
    await act(async () => {});
    await act(async () => {
      await fireEvent.press(screen.getByText('Skip for now'));
    });
    expect(mockMoveOn).not.toHaveBeenCalled();
    expect(mockCheckWalletEligibility).toHaveBeenCalledTimes(1);
    expect(mockCheckWalletEligibility).toHaveBeenCalledWith({
      cardId: 'card-physical',
      lastFour: '4242',
    });

    await act(async () => {
      jest.advanceTimersByTime(RECHECK_MS);
    });
    expect(mockCheckWalletEligibility).toHaveBeenCalledTimes(2);

    mockCheckWalletEligibility.mockResolvedValue(WalletEligibility.Eligible);
    await act(async () => {
      jest.advanceTimersByTime(RECHECK_MS);
    });
    await act(async () => {
      await fireEvent.press(screen.getByText('Skip for now'));
    });

    expect(mockMoveOn).toHaveBeenCalledTimes(1);
  });

  it('gives Skip back to a member whose card Google keeps provisioning, and records it once it lands', async () => {
    mockCards = [physicalCard];
    mockConfirmCardInWallet.mockResolvedValue(WalletAddResult.Added);
    const screen = await render(renderScreen());
    await act(async () => {});

    await act(async () => {
      jest.advanceTimersByTime(PENDING_HOLD_MS - RECHECK_MS);
    });
    await act(async () => {
      await fireEvent.press(screen.getByText('Skip for now'));
    });
    expect(mockMoveOn).not.toHaveBeenCalled();

    await act(async () => {
      jest.advanceTimersByTime(RECHECK_MS);
    });
    await act(async () => {
      await fireEvent.press(screen.getByText('Skip for now'));
    });
    expect(mockMoveOn).toHaveBeenCalledTimes(1);
    expect(screen.queryByLabelText('Add to Apple Wallet')).toBeNull();

    mockCheckWalletEligibility.mockResolvedValue(WalletEligibility.AlreadyHeld);
    await act(async () => {
      jest.advanceTimersByTime(RECHECK_MS);
    });

    expect(mockConfirmCardInWallet).toHaveBeenCalledTimes(1);
    expect(mockAddCardToWallet).not.toHaveBeenCalled();
  });

  /** Skip moves the member on with the token still pending, so the offer is covered,
   *  or gone once the activation is done. Google lands the token afterwards. */
  it.each([
    ['covered by the next step', 'card-covered', () => undefined],
    ['gone', 'card-gone', (screen: { unmount: () => void }) => screen.unmount()],
  ])(
    'records a card that lands once the offer is %s, once and without a second push',
    async (_, cardId, leaveOffer) => {
      mockCards = [{ ...physicalCard, id: cardId }];
      mockConfirmCardInWallet.mockResolvedValue(WalletAddResult.Added);
      const screen = await render(renderScreen());
      await act(async () => {});
      await act(async () => {
        jest.advanceTimersByTime(PENDING_HOLD_MS);
      });
      await act(async () => {
        await fireEvent.press(screen.getByText('Skip for now'));
      });
      expect(mockMoveOn).toHaveBeenCalledTimes(1);
      leaveOffer(screen);

      mockCheckWalletEligibility.mockResolvedValue(WalletEligibility.AlreadyHeld);
      await act(async () => {
        jest.advanceTimersByTime(RECHECK_MS);
      });
      await act(async () => {
        jest.advanceTimersByTime(RECHECK_MS);
      });

      expect(mockConfirmCardInWallet).toHaveBeenCalledTimes(1);
      expect(mockConfirmCardInWallet).toHaveBeenCalledWith(
        { cardId, lastFour: '4242' },
        expect.any(Function),
      );
      expect(mockAddCardToWallet).not.toHaveBeenCalled();
      expect(mockMoveOn).toHaveBeenCalledTimes(1);
    },
  );
});
