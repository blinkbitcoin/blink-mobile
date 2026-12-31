import { gql } from '@apollo/client';
import { useApolloClient } from '@apollo/client/react';
import { useCardWalletAddConfirmMutation } from '@app/graphql/generated';
import { useInFlightGuard } from '@app/hooks/use-in-flight-guard';
import { useIsMounted } from '@app/hooks/use-is-mounted';
import { useI18nContext } from '@app/i18n/i18n-react';
import { toastShow } from '@app/utils/toast';
import { useNavigation } from '@react-navigation/native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { WalletAddResult, type WalletCard, WalletEligibility } from '../types';
import { fetchCardProvisioningData } from '../utils/card-provisioning-data';
import {
  addCardToWallet,
  checkWalletEligibility,
  confirmCardInWallet,
} from '../utils/wallet-provisioning';
import { type WatchNews, watchPendingToken } from '../utils/wallet-token-watch';

gql`
  mutation cardWalletAddConfirm($input: CardWalletAddConfirmInput!) {
    cardWalletAddConfirm(input: $input) {
      id
      walletAddedAt
    }
  }
`;

/** Cards blink-card has recorded in the wallet in this run of the app, so each screen
 *  that finds one there does not record it again. A failed record is left out, so the
 *  next screen, or the next start, tries once more. */
const recordedHeldCardIds = new Set<string>();

/** How long a token Google is still provisioning holds the member: one that takes longer
 *  is still watched, and recorded once it lands, but no longer keeps them from going on.
 *  A record blink-card has not answered holds them as long, for the same reason, whether
 *  the screen, the card's watch or an add the member started runs it. */
const PENDING_WALLET_HOLD_MS = 30_000;

/** Where the shown card stands with the wallet, and with blink-card's record of it. */
const WalletState = {
  /** No card to ask the wallet about yet. */
  NoCard: 'noCard',
  /** The wallet is being asked about the card. */
  Checking: 'checking',
  /** The wallet can take the card. */
  Offered: 'offered',
  /** The wallet could not be asked, which says nothing about it: an add asks again. */
  CheckFailed: 'checkFailed',
  /** No wallet here takes cards. */
  Unavailable: 'unavailable',
  /** Google is still provisioning a token for the card, which is watched until it
   *  settles. */
  Provisioning: 'provisioning',
  /** The watched token landed, and the card's watch is recording it with blink-card. */
  Landing: 'landing',
  /** The wallet holds the card: the screen records it with blink-card right away, so a
   *  card is never left here. */
  Held: 'held',
  /** The wallet holds the card, and blink-card's record of it is under way. */
  Recording: 'recording',
  /** The wallet holds the card but blink-card has not recorded it: an add tries only the
   *  record again, since a second one would push the card to the wallet twice. */
  Unconfirmed: 'unconfirmed',
  /** The wallet holds the card and blink-card has recorded it. */
  Added: 'added',
} as const;

type WalletState = (typeof WalletState)[keyof typeof WalletState];

/** A token Google provisions for the card, followed from the answer that first left the
 *  card provisioning, through its record and back, until the wallet answers. */
type FollowedToken = { readonly card: WalletCard };

/** Where a card stands, kept with the card it is about and the token it follows. */
type CardState = { card: WalletCard; state: WalletState; token?: FollowedToken };

/** blink-card's record of a card the wallet holds, run by an add the member started. */
type AddRecord = { readonly card: WalletCard };

/** What the wallet's answer makes of the card. */
const STATE_OF_ANSWER: Record<WalletEligibility, WalletState> = {
  [WalletEligibility.Checking]: WalletState.Checking,
  [WalletEligibility.Eligible]: WalletState.Offered,
  [WalletEligibility.Error]: WalletState.CheckFailed,
  [WalletEligibility.Unavailable]: WalletState.Unavailable,
  [WalletEligibility.Pending]: WalletState.Provisioning,
  [WalletEligibility.AlreadyHeld]: WalletState.Held,
};

/** The button stays for a card the wallet can take, after a check that failed, and for
 *  an add blink-card has not recorded yet. */
const OFFERED_STATES: readonly WalletState[] = [
  WalletState.Offered,
  WalletState.CheckFailed,
  WalletState.Unconfirmed,
];

/** Where the card stands is still being worked out: the wallet has not answered, Google
 *  is still provisioning it, or blink-card has not answered its record. */
const SETTLING_STATES: readonly WalletState[] = [
  WalletState.Checking,
  WalletState.Provisioning,
  WalletState.Landing,
  WalletState.Held,
  WalletState.Recording,
];

/** The card's watch follows a token Google is still provisioning, or records one that
 *  landed. */
const TOKEN_STATES: readonly WalletState[] = [WalletState.Provisioning, WalletState.Landing];

/** blink-card's record of a card the wallet holds is under way, on the screen or in the
 *  card's watch. */
const RECORD_STATES: readonly WalletState[] = [WalletState.Landing, WalletState.Recording];

/** The token a card's new state follows: the one it already followed, as the watch goes
 *  from looking to recording and back, or a new one. */
const tokenOfState = (
  previous: CardState | undefined,
  card: WalletCard,
  state: WalletState,
): FollowedToken | undefined => {
  if (!TOKEN_STATES.includes(state)) return undefined;
  const followedToken = previous?.card === card ? previous.token : undefined;
  return followedToken ?? { card };
};

/** Where the screen stands with the card once its watch tells it something. */
const stateOfWatchNews = (news: WatchNews): WalletState => {
  if (news.kind === 'recording') return WalletState.Landing;
  if (news.kind === 'lookingAgain') return WalletState.Provisioning;
  return STATE_OF_ANSWER[news.answer];
};

/** A watch started by the operation that learned of the token, apart from any screen's
 *  following of it, has nothing to tell. */
const ignoreWatchNews = () => undefined;

export const useAddToWallet = (cardId: string | undefined, lastFour: string | undefined) => {
  const { LL } = useI18nContext();
  const navigation = useNavigation();
  const client = useApolloClient();
  const [confirmWalletAddMutation] = useCardWalletAddConfirmMutation();
  const [cardState, setCardState] = useState<CardState>();
  const [isAdding, setIsAdding] = useState(false);
  const [addRecord, setAddRecord] = useState<AddRecord>();
  const { run } = useInFlightGuard();
  const isMounted = useIsMounted();

  const walletCard = useMemo<WalletCard | undefined>(() => {
    if (!cardId) return undefined;
    if (!lastFour) return undefined;
    return { cardId, lastFour };
  }, [cardId, lastFour]);
  const shownCardRef = useRef(walletCard);
  /** Until the shown card's own answer is in, its wallet is still being checked: where a
   *  card shown before it stood is never read as its own. */
  const walletState = useMemo<WalletState>(() => {
    if (!walletCard) return WalletState.NoCard;
    if (cardState?.card !== walletCard) return WalletState.Checking;
    return cardState.state;
  }, [walletCard, cardState]);
  /** An answer only lands on the card it was asked for, while its screen is mounted. */
  const isCardShown = useCallback(
    (card: WalletCard) => isMounted() && shownCardRef.current === card,
    [isMounted],
  );
  /** The card is shown on the screen the member is looking at, the only place a wallet
   *  sheet for it may open. */
  const isCardInFront = useCallback(
    (card: WalletCard) => isCardShown(card) && navigation.isFocused(),
    [isCardShown, navigation],
  );
  const settle = useCallback(
    (card: WalletCard, state: WalletState) => {
      if (!isCardShown(card)) return;
      setCardState((previous) => ({ card, state, token: tokenOfState(previous, card, state) }));
    },
    [isCardShown],
  );

  const confirmWalletAdd = useCallback(
    async (id: string) => {
      const { data } = await confirmWalletAddMutation({
        variables: { input: { cardId: id } },
      });
      if (!data?.cardWalletAddConfirm.walletAddedAt) {
        throw new Error('blink-card did not record the card in the wallet');
      }
    },
    [confirmWalletAddMutation],
  );

  /** A check that fails, reported where the wallet is asked, says nothing about the
   *  wallet, so it is kept apart from a wallet that cannot take the card, and the button
   *  stays to try again. */
  const checkEligibility = useCallback(
    (card: WalletCard): Promise<WalletEligibility> =>
      checkWalletEligibility(card).catch(() => WalletEligibility.Error),
    [],
  );

  /** Records a card the wallet came to hold while no one may be looking, as after the
   *  member moved on from the screen that watched it. One turned away because another
   *  card's add holds the wallet is tried again by the watch. */
  const recordHeldCardAnywhere = useCallback(
    async (card: WalletCard) => {
      if (recordedHeldCardIds.has(card.cardId)) return { isTurnedAway: false };
      const result = await confirmCardInWallet(card, confirmWalletAdd).catch(
        () => WalletAddResult.Unconfirmed,
      );
      if (result === WalletAddResult.Added) recordedHeldCardIds.add(card.cardId);
      return { isTurnedAway: result === WalletAddResult.Busy };
    },
    [confirmWalletAdd],
  );

  /** Starts the card's watch as soon as a token Google is still provisioning is learned
   *  of, or joins the one running, whether this screen still shows the card or not: the
   *  token is recorded once it lands even after Back or a card switch. Only the screen's
   *  own following of it is tied to the screen. */
  const recordHeldCardAnywhereRef = useRef(recordHeldCardAnywhere);
  useEffect(() => {
    recordHeldCardAnywhereRef.current = recordHeldCardAnywhere;
  }, [recordHeldCardAnywhere]);
  const watchLeftToken = useCallback((card: WalletCard) => {
    const record = (held: WalletCard) => recordHeldCardAnywhereRef.current(held);
    watchPendingToken(card, record, ignoreWatchNews);
  }, []);

  /** Records a card the wallet holds once its screen moved off it. One turned away because
   *  another card's add held the wallet is left to the card's watch, which records it
   *  again while it runs. */
  const recordAfterLeaving = useCallback(
    async (card: WalletCard) => {
      const { isTurnedAway } = await recordHeldCardAnywhereRef.current(card);
      if (isTurnedAway) watchLeftToken(card);
    },
    [watchLeftToken],
  );

  /** A card the wallet already holds, as after an add whose record failed, possibly
   *  before a restart, is recorded rather than pushed to the wallet again. A record that
   *  does not land leaves the button to try only the record again, as after an add. */
  const recordHeldCard = useCallback(
    async (card: WalletCard) => {
      if (recordedHeldCardIds.has(card.cardId)) {
        settle(card, WalletState.Added);
        return;
      }
      settle(card, WalletState.Recording);
      /** A record that joins another screen's add of the card shares its failure, which
       *  leaves the record owed rather than the card stuck mid-record. */
      const result = await confirmCardInWallet(card, confirmWalletAdd).catch(
        () => WalletAddResult.Unconfirmed,
      );
      const isRecorded = result === WalletAddResult.Added;
      if (isRecorded) recordedHeldCardIds.add(card.cardId);
      /** The screen moved off the card, so its button can no longer try the record
       *  again: the card's watch does. */
      const isRecordLeftOwed = !isRecorded && !isCardShown(card);
      if (isRecordLeftOwed) watchLeftToken(card);
      const recordedState = isRecorded ? WalletState.Added : WalletState.Unconfirmed;
      settle(card, recordedState);
      const isRecordFailed = result === WalletAddResult.Unconfirmed;
      const shouldSayRecordFailed = isRecordFailed && isCardInFront(card);
      if (shouldSayRecordFailed) toastShow({ message: LL.errors.unexpectedError(), LL });
    },
    [settle, confirmWalletAdd, isCardShown, watchLeftToken, isCardInFront, LL],
  );

  /** The latest record, read where an answer lands, so the checks and watches that
   *  settle answers do not start again on every render. */
  const recordHeldCardRef = useRef(recordHeldCard);
  useEffect(() => {
    recordHeldCardRef.current = recordHeldCard;
  }, [recordHeldCard]);

  /** Where the wallet's answer leaves the shown card. One the wallet holds is recorded
   *  with blink-card right away, while its screen still shows it. */
  const settleAnswer = useCallback(
    (card: WalletCard, state: WalletState) => {
      if (state !== WalletState.Held) {
        settle(card, state);
        return;
      }
      if (isCardShown(card)) recordHeldCardRef.current(card);
    },
    [settle, isCardShown],
  );

  useEffect(() => {
    shownCardRef.current = walletCard;
    if (!walletCard) return;

    let isCurrent = true;
    const checkWallet = async () => {
      const answer = await checkEligibility(walletCard);
      if (answer === WalletEligibility.Pending) watchLeftToken(walletCard);
      /** A card the wallet already holds is recorded too once the screen moved off it. */
      const isHeldAfterLeaving = answer === WalletEligibility.AlreadyHeld && !isCurrent;
      if (isHeldAfterLeaving) recordAfterLeaving(walletCard);
      if (isCurrent) settleAnswer(walletCard, STATE_OF_ANSWER[answer]);
    };
    checkWallet();

    return () => {
      isCurrent = false;
    };
  }, [walletCard, checkEligibility, watchLeftToken, recordAfterLeaving, settleAnswer]);

  const isProvisioning = walletState === WalletState.Provisioning;
  const isTokenWatched = TOKEN_STATES.includes(walletState);
  /** The token the shown card's watch follows, while it does. */
  const followedToken = isTokenWatched ? cardState?.token : undefined;

  /** The token that has held the member long enough, counted from the answer that first
   *  left the card provisioning: the watch going on to record it and back, as after a
   *  record turned away as busy, does not start the hold again. A token left behind by a
   *  later add is a new one, so it holds them again. */
  const [tokenHeldLongEnough, setTokenHeldLongEnough] = useState<FollowedToken>();
  useEffect(() => {
    if (!followedToken) return undefined;
    const timer = setTimeout(() => setTokenHeldLongEnough(followedToken), PENDING_WALLET_HOLD_MS);
    return () => clearTimeout(timer);
  }, [followedToken]);
  const isTokenHoldOver = followedToken !== undefined && tokenHeldLongEnough === followedToken;
  const isProvisioningHoldOver = isProvisioning && isTokenHoldOver;

  /** Where the card stood once blink-card had left its record unanswered long enough. The
   *  card is never pushed again meanwhile, and the record still lands once it answers. */
  const isRecording = RECORD_STATES.includes(walletState);
  const [recordHeldLongEnough, setRecordHeldLongEnough] = useState<CardState>();
  useEffect(() => {
    if (!isRecording) return undefined;
    const timer = setTimeout(() => setRecordHeldLongEnough(cardState), PENDING_WALLET_HOLD_MS);
    return () => clearTimeout(timer);
  }, [isRecording, cardState]);
  const isRecordHoldOver = isRecording && recordHeldLongEnough === cardState;

  /** The add's record that has held the member long enough, counted from when the add
   *  came down to it. */
  const [addRecordHeldLongEnough, setAddRecordHeldLongEnough] = useState<AddRecord>();
  useEffect(() => {
    if (!addRecord) return undefined;
    const timer = setTimeout(() => setAddRecordHeldLongEnough(addRecord), PENDING_WALLET_HOLD_MS);
    return () => clearTimeout(timer);
  }, [addRecord]);
  const isAddRecordHoldOver = addRecord !== undefined && addRecordHeldLongEnough === addRecord;

  /** A token Google is still provisioning settles on its own. The card's watch outlives
   *  this screen, so the card is recorded once it lands even after the member moved on,
   *  and the screen follows it while it shows the card: the record of a token that
   *  landed holds the member as any record does, a card held is already recorded once
   *  the watch ends, and a token that failed offers the add. */
  useEffect(() => {
    if (!isTokenWatched || !walletCard) return undefined;
    return watchPendingToken(walletCard, recordHeldCardAnywhere, (news) =>
      settleAnswer(walletCard, stateOfWatchNews(news)),
    );
  }, [isTokenWatched, walletCard, recordHeldCardAnywhere, settleAnswer]);

  const fetchProvisioningData = useCallback(
    (id: string) => fetchCardProvisioningData(client, id),
    [client],
  );

  /** An add the member started is down to blink-card's record of the card, which holds
   *  them no longer than any record does. */
  const holdAddRecord = useCallback(
    (card: WalletCard) => {
      if (isMounted()) setAddRecord({ card });
    },
    [isMounted],
  );

  /** Records from the button a card the wallet already holds. One recorded since, by the
   *  card's watch or another screen, is not recorded again. */
  const recordFromButton = useCallback(
    (card: WalletCard): Promise<WalletAddResult> => {
      if (recordedHeldCardIds.has(card.cardId)) return Promise.resolve(WalletAddResult.Added);
      holdAddRecord(card);
      return confirmCardInWallet(card, confirmWalletAdd);
    },
    [holdAddRecord, confirmWalletAdd],
  );

  /** What the button does now: record an add the wallet already took, or ask the wallet
   *  again and push the card to it. The wallet is asked right before every push, so a
   *  card added from the wallet itself, or a token it began, since its last answer is
   *  recorded or watched, never pushed twice. */
  const runWalletAdd = useCallback(
    async (card: WalletCard): Promise<WalletAddResult | undefined> => {
      if (walletState === WalletState.Unconfirmed) return recordFromButton(card);
      const answer = await checkEligibility(card);
      if (answer === WalletEligibility.AlreadyHeld) return recordFromButton(card);
      if (answer === WalletEligibility.Pending) return WalletAddResult.Pending;
      settle(card, STATE_OF_ANSWER[answer]);
      if (answer === WalletEligibility.Error) throw new Error('The wallet check failed');
      if (answer !== WalletEligibility.Eligible) return undefined;
      /** The wallet sheet opens only while this card is still the one in front, which
       *  the wallet checks right before it shows its sheet. A card switched, or a screen
       *  left, while the wallet answered does not even ask blink-card for the card's
       *  wallet data. */
      const isAskerInFront = () => isCardInFront(card);
      if (!isAskerInFront()) return WalletAddResult.Stale;
      return addCardToWallet(card, {
        fetchData: fetchProvisioningData,
        confirm: confirmWalletAdd,
        isAskerInFront,
        onRecording: () => holdAddRecord(card),
      });
    },
    [
      walletState,
      recordFromButton,
      checkEligibility,
      settle,
      isCardInFront,
      fetchProvisioningData,
      confirmWalletAdd,
      holdAddRecord,
    ],
  );

  const isOffered = OFFERED_STATES.includes(walletState);

  const addToWallet = useCallback(async (): Promise<WalletAddResult | undefined> => {
    /** Only a card the button is offered for: one still being checked, provisioned or
     *  recorded is never pushed to the wallet. */
    if (!walletCard || !isOffered) return undefined;

    /** One wallet sheet at a time, and an answer only lands on the screen and the card
     *  that asked for it, while that screen is in front: a card switched or a screen left
     *  mid-add gets a stale answer, so it never moves the member on from elsewhere. */
    return run(async () => {
      const isStillInFront = () => isCardInFront(walletCard);
      setIsAdding(true);
      try {
        const result = await runWalletAdd(walletCard);
        const isCardAdded = result === WalletAddResult.Added;
        const isCardUnconfirmed = result === WalletAddResult.Unconfirmed;
        if (isCardAdded) {
          recordedHeldCardIds.add(walletCard.cardId);
          settle(walletCard, WalletState.Added);
        }
        if (isCardUnconfirmed) settle(walletCard, WalletState.Unconfirmed);
        /** The screen moved off the card, so its button can no longer try the record
         *  again: the card's watch does. */
        const isRecordLeftOwed = isCardUnconfirmed && !isCardShown(walletCard);
        if (isRecordLeftOwed) watchLeftToken(walletCard);
        /** A sheet that closed and may have left a token behind, one Google is still
         *  provisioning or one the wallet could not say about, has the card watched until
         *  the wallet answers: never pushed twice, and Skip waits for it. */
        const isTokenLeftBehind = result === WalletAddResult.Pending;
        if (isTokenLeftBehind) {
          watchLeftToken(walletCard);
          settle(walletCard, WalletState.Provisioning);
        }
        const isAnswerStale = (isCardAdded || isCardUnconfirmed) && !isStillInFront();
        if (isAnswerStale) return WalletAddResult.Stale;
        if (isCardUnconfirmed) toastShow({ message: LL.errors.unexpectedError(), LL });
        return result;
      } catch {
        /** A screen left mounted under the one the user moved on to keeps its state, but
         *  does not raise its toast over that screen. */
        if (isStillInFront()) toastShow({ message: LL.errors.unexpectedError(), LL });
        return undefined;
      } finally {
        if (isMounted()) {
          setIsAdding(false);
          setAddRecord(undefined);
        }
      }
    });
  }, [
    walletCard,
    isOffered,
    run,
    isCardInFront,
    runWalletAdd,
    isCardShown,
    watchLeftToken,
    settle,
    isMounted,
    LL,
  ]);

  const canAddToWallet = isOffered;
  /** Only a wallet that cannot take a card at all: a failed check, a card already held,
   *  or one Google is still provisioning, is not. */
  const isWalletUnavailable = walletState === WalletState.Unavailable;
  /** Where the card stands is still being worked out, or an add is running: nothing that
   *  moves the member on should go ahead of it, short of a token Google takes too long
   *  to provision, or a record blink-card takes too long to answer. */
  const isStateSettling = SETTLING_STATES.includes(walletState);
  const isHoldOver = isProvisioningHoldOver || isRecordHoldOver;
  const isMemberHeld = isStateSettling && !isHoldOver;
  /** The wallet's sheet holds the member as long as it is open; only the record left after
   *  it holds them no longer than any record does. */
  const isAddHeld = isAdding && !isAddRecordHoldOver;
  const isWalletSettling = isAddHeld || isMemberHeld;

  return { canAddToWallet, isWalletUnavailable, isWalletSettling, isAdding, addToWallet };
};
