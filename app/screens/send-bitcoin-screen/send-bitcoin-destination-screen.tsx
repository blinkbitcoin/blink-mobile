import { gql } from '@apollo/client';
import { BlinkIcon } from '@app/components/atomic/blink-icon';
import { BlinkPrimaryButton } from '@app/components/atomic/blink-primary-button';
import { PhoneInput, type PhoneInputInfo } from '@app/components/phone-input';
import { Screen } from '@app/components/screen';
import { getDevScenario } from '@app/config/dev-scenario';
import {
  type UserContact,
  useAccountDefaultWalletLazyQuery,
  useRealtimePriceQuery,
  useSendBitcoinDestinationQuery,
  useUsernameAvailableLazyQuery,
} from '@app/graphql/generated';
import { useIsAuthed } from '@app/graphql/is-authed-context';
import { useAppConfig, useDisplayCurrency } from '@app/hooks';
import { useActiveWallet } from '@app/hooks/use-active-wallet';
import { useInitialAccessibilityFocus } from '@app/hooks/use-initial-accessibility-focus';
import { useScanContext } from '@app/hooks/use-scan-context';
import { useI18nContext } from '@app/i18n/i18n-react';
import type { RootStackParamList } from '@app/navigation/stack-param-lists';
import { fonts } from '@app/rne-theme/fonts';
import { radius } from '@app/rne-theme/radius';
import { MAX_FONT_SIZE_MULTIPLIER } from '@app/rne-theme/text-scaling';
import { groupTitleGap } from '@app/rne-theme/tokens';
import { useSelfCustodialContactList } from '@app/self-custodial/hooks/use-contact-list';
import { useSparkNetwork } from '@app/self-custodial/hooks/use-spark-network';
import { useSelfCustodialWallet } from '@app/self-custodial/providers/wallet';
import { ActiveWalletStatus } from '@app/types/wallet';
import { logParseDestinationResult } from '@app/utils/analytics';
import { reportError } from '@app/utils/error-logging';
import { normalizeString } from '@app/utils/helper';
import { isPhoneNumber, parseValidPhoneNumber, sanitizePhoneNumber } from '@app/utils/phone';
import { labelledTestProps } from '@app/utils/testProps';
import { toastShow } from '@app/utils/toast';
import { PaymentType } from '@blinkbitcoin/blink-client';
import Clipboard from '@react-native-clipboard/clipboard';
import { type RouteProp, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { SearchBar } from '@rn-vui/base';
import { ListItem, makeStyles, Text, useTheme } from '@rn-vui/themed';
import type { CountryCode, PhoneNumber } from 'libphonenumber-js/mobile';
import React, { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { ActivityIndicator, type TextInputInstance, TouchableOpacity, View } from 'react-native';
import { FlatList } from 'react-native-gesture-handler';
import { isInt } from 'validator';
import { ConfirmDestinationModal } from './confirm-destination-modal';
import { DestinationInformation } from './destination-information';
import { useDestinationErrorFeedback } from './hooks/use-destination-error-feedback';
import { toWalletBalances } from './hooks/use-send-wallets';
import {
  DestinationDirection,
  InvalidDestinationReason,
  isMerchantChoiceDestination,
} from './payment-destination/index.types';
import { resolveDestination } from './payment-destination/resolve-destination';
import {
  DestinationState,
  SendBitcoinActions,
  type SendBitcoinDestinationAction,
  type SendBitcoinDestinationState,
  sendBitcoinDestinationReducer,
} from './send-bitcoin-reducer';
import { SingleLinePlaceholderInput } from './single-line-placeholder-input';

gql`
  query sendBitcoinDestination {
    globals {
      network
    }
    me {
      id
      defaultAccount {
        id
        wallets {
          id
        }
      }
      contacts {
        id
        handle
        username
        alias
        transactionsCount
      }
    }
  }

  query usernameAvailable($username: Username!) {
    usernameAvailable(username: $username)
  }

  query accountDefaultWallet($walletCurrency: WalletCurrency, $username: Username!) {
    accountDefaultWallet(walletCurrency: $walletCurrency, username: $username) {
      id
    }
  }
`;

const defaultDestinationState: SendBitcoinDestinationState = {
  unparsedDestination: '',
  destinationState: DestinationState.Entering,
};

type Props = {
  route: RouteProp<RootStackParamList, 'sendBitcoinDestination'>;
};
const InputType = {
  Search: 'search',
  Phone: 'phone',
} as const;

type TInputType = (typeof InputType)[keyof typeof InputType] | null;

const wordMatchesContact = (searchWord: string, contact: UserContact): boolean => {
  let contactPrettyNameMatchesSearchWord: boolean;

  const contactNameMatchesSearchWord = contact.handle
    .toLowerCase()
    .includes(searchWord.toLowerCase());

  if (contact.handle) {
    contactPrettyNameMatchesSearchWord = contact.handle
      .toLowerCase()
      .includes(searchWord.toLowerCase());
  } else {
    contactPrettyNameMatchesSearchWord = false;
  }

  return contactNameMatchesSearchWord || contactPrettyNameMatchesSearchWord;
};

/** A contact's handle as an address: a bare username gets this instance's host. */
const toContactAddress = (handle: string, lnAddressHostname: string): string =>
  handle && !handle.includes('@') ? `${handle}@${lnAddressHostname}` : handle;

const matchCheck = (
  newSearchText: string,
  allContacts: UserContact[],
  activeInput: TInputType,
): UserContact[] => {
  const baseContacts =
    activeInput === InputType.Phone
      ? allContacts.filter((contact) => isPhoneNumber(contact.handle))
      : allContacts;

  if (newSearchText.length === 0) {
    return baseContacts;
  }

  const searchWordArray = newSearchText.split(' ').filter((text) => text.trim().length > 0);

  return baseContacts.filter((contact) =>
    searchWordArray.some((word) => wordMatchesContact(word, contact)),
  );
};

/** What makes the lookup in flight outdated: new text, or another lookup. */
const SUPERSEDING_ACTIONS: ReadonlySet<SendBitcoinActions> = new Set([
  SendBitcoinActions.SetUnparsedDestination,
  SendBitcoinActions.SetUnparsedPastedDestination,
  SendBitcoinActions.SetValidating,
]);

const SendBitcoinDestinationScreen: React.FC<Props> = ({ route }) => {
  const styles = usestyles();
  const {
    theme: { colors },
  } = useTheme();

  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParamList, 'sendBitcoinDestination'>>();
  const isAuthed = useIsAuthed();
  const activeWallet = useActiveWallet();
  const { isSelfCustodial, isReady: isWalletReady } = activeWallet;
  const { sdk, connectedAccountId } = useSelfCustodialWallet();
  const sparkNetwork = useSparkNetwork();

  const [destinationState, dispatch] = useReducer(
    sendBitcoinDestinationReducer,
    defaultDestinationState,
  );

  /** Grows each time a lookup in flight is superseded, so that its late answer is dropped. */
  const lookupIdRef = useRef(0);
  const dispatchDestinationStateAction = useCallback((action: SendBitcoinDestinationAction) => {
    if (SUPERSEDING_ACTIONS.has(action.type)) lookupIdRef.current += 1;
    dispatch(action);
  }, []);

  const activeInputRef = useRef<TInputType>(InputType.Search);
  // mirrors activeInputRef for rendering; the ref stays for reads in handlers and effects
  // that must see a focus change made earlier in the same handler
  const [activeInput, setActiveInput] = useState<TInputType>(InputType.Search);
  const destinationFieldRef = useRef<TextInputInstance>(null);
  useInitialAccessibilityFocus(destinationFieldRef);

  const [rawPhoneNumber, setRawPhoneNumber] = useState<string>('');
  const [keepCountryCode, setKeepCountryCode] = useState<boolean>(true);
  const [defaultPhoneInputInfo, setDefaultPhoneInputInfo] = useState<PhoneInputInfo | null>(null);

  const [goToNextScreenWhenValid, setGoToNextScreenWhenValid] = React.useState(false);

  const { loading, data } = useSendBitcoinDestinationQuery({
    fetchPolicy: 'cache-and-network',
    returnPartialData: true,
    skip: !isAuthed || isSelfCustodial,
  });

  const { myWalletIds, bitcoinNetwork, lnurlDomains } = useScanContext();
  const { displayCurrency } = useDisplayCurrency();

  /** Custodial only: a self-custodial sender is priced from the SDK feed instead. */
  const isPriceRefreshSkipped = !isAuthed || isSelfCustodial;
  useRealtimePriceQuery({ fetchPolicy: 'network-only', skip: isPriceRefreshSkipped });

  const wallets = useMemo(() => {
    if (isSelfCustodial) {
      return toWalletBalances(activeWallet.wallets);
    }
    return data?.me?.defaultAccount.wallets;
  }, [isSelfCustodial, activeWallet.wallets, data?.me?.defaultAccount.wallets]);
  const selfCustodialContacts = useSelfCustodialContactList(isSelfCustodial);
  const contacts = useMemo(
    () => (isSelfCustodial ? selfCustodialContacts : (data?.me?.contacts ?? [])),
    [isSelfCustodial, selfCustodialContacts, data?.me?.contacts],
  );
  const contactHandleSet = useMemo(
    () => new Set(contacts.map((contact) => normalizeString(contact.handle))),
    [contacts],
  );

  const { LL } = useI18nContext();
  const [accountDefaultWalletQuery] = useAccountDefaultWalletLazyQuery({
    fetchPolicy: 'no-cache',
  });
  const [usernameAvailableQuery] = useUsernameAvailableLazyQuery({ fetchPolicy: 'no-cache' });

  const [matchingContacts, setMatchingContacts] = useState<UserContact[]>([]);

  const allContacts: UserContact[] = useMemo(
    () =>
      (contacts.slice() ?? []).sort((a, b) => {
        return b.transactionsCount - a.transactionsCount;
      }),
    [contacts],
  );

  const {
    appConfig: {
      blinkInstance: { lnAddressHostname },
    },
  } = useAppConfig();

  const [selectedId, setSelectedId] = useState('');

  const handleSelection = useCallback((id: string) => {
    setSelectedId((currentId) => (currentId === id ? '' : id));
  }, []);

  // The list shows nothing when no contact matches; only loading has something to show.
  const ListEmptyContent = loading ? (
    <View style={styles.activityIndicatorContainer}>
      <ActivityIndicator size="large" color={colors.accent} />
    </View>
  ) : undefined;

  const updateMatchingContacts = useCallback(
    (newSearchText: string) => {
      const matching = matchCheck(newSearchText, allContacts, activeInputRef.current);
      setMatchingContacts(matching);
    },
    [allContacts],
  );

  const reset = useCallback(() => {
    dispatchDestinationStateAction({
      type: 'set-unparsed-destination',
      payload: { unparsedDestination: '' },
    });
    setGoToNextScreenWhenValid(false);
    setSelectedId('');
    updateMatchingContacts('');
  }, [dispatchDestinationStateAction, updateMatchingContacts]);

  const willInitiateValidation = useCallback(() => {
    if (!bitcoinNetwork || !wallets || !contacts) {
      return false;
    }

    dispatchDestinationStateAction({
      type: SendBitcoinActions.SetValidating,
      payload: {},
    });
    return true;
  }, [dispatchDestinationStateAction, bitcoinNetwork, wallets, contacts]);

  const parseValidPhone = useCallback(
    (input: string) => {
      if (!defaultPhoneInputInfo) return null;
      return parseValidPhoneNumber(input, defaultPhoneInputInfo.countryCode as CountryCode);
    },
    [defaultPhoneInputInfo],
  );

  const validateDestination = useCallback(
    async (rawInput: string, lookupId: number) => {
      const isSuperseded = () => lookupId !== lookupIdRef.current;
      if (isSuperseded()) return;

      // extra check for typescript even though these were checked in willInitiateValidation
      if (!bitcoinNetwork || !wallets || !contacts) {
        return;
      }

      const isValidPhone = parseValidPhone(rawInput);

      if (activeInputRef.current === InputType.Phone) {
        if (!isValidPhone?.isValid()) {
          dispatchDestinationStateAction({
            type: SendBitcoinActions.SetPhoneInvalid,
            payload: {},
          });
          return;
        }
      }

      if (activeInputRef.current === InputType.Search) {
        if (isValidPhone?.isValid() || isInt(rawInput)) {
          dispatchDestinationStateAction({
            type: SendBitcoinActions.SetPhoneNotAllowed,
            payload: {},
          });
          return;
        }
      }

      const wrappedDestination = await resolveDestination(
        {
          rawInput,
          myWalletIds,
          bitcoinNetwork,
          lnurlDomains,
          accountDefaultWalletQuery,
          displayCurrency,
        },
        { sdk, network: sparkNetwork, accountId: connectedAccountId },
        lnAddressHostname,
        usernameAvailableQuery,
      );
      if (isSuperseded()) return;
      logParseDestinationResult(wrappedDestination);

      if (isMerchantChoiceDestination(wrappedDestination)) {
        setGoToNextScreenWhenValid(false);
        dispatchDestinationStateAction({
          type: SendBitcoinActions.SetUnparsedDestination,
          payload: { unparsedDestination: rawInput },
        });
        navigation.navigate('merchantSelection', {
          merchants: wrappedDestination.validDestination.merchants,
        });
        return;
      }

      if (wrappedDestination.valid === false) {
        if (wrappedDestination.invalidReason === InvalidDestinationReason.SelfPayment) {
          dispatchDestinationStateAction({
            type: SendBitcoinActions.SetUnparsedDestination,
            payload: {
              unparsedDestination: rawInput,
            },
          });
          navigation.navigate('conversionDetails');
          return;
        }

        dispatchDestinationStateAction({
          type: SendBitcoinActions.SetInvalid,
          payload: {
            invalidDestination: wrappedDestination,
            unparsedDestination: rawInput,
          },
        });
        return;
      }

      if (
        wrappedDestination.destinationDirection === DestinationDirection.Send &&
        wrappedDestination.validDestination.paymentType === PaymentType.Intraledger
      ) {
        const normalizedHandle = normalizeString(wrappedDestination.validDestination.handle);
        const hasConfirmedUsername =
          normalizeString(destinationState.confirmationUsernameType?.username) ===
            normalizedHandle && destinationState.unparsedDestination === rawInput;

        if (!contactHandleSet.has(normalizedHandle) && !hasConfirmedUsername) {
          dispatchDestinationStateAction({
            type: SendBitcoinActions.SetRequiresUsernameConfirmation,
            payload: {
              validDestination: wrappedDestination,
              unparsedDestination: rawInput,
              confirmationUsernameType: {
                type: 'new-username',
                username: wrappedDestination.validDestination.handle,
              },
            },
          });
          return;
        }
      }

      if (
        wrappedDestination.destinationDirection === DestinationDirection.Send &&
        wrappedDestination.validDestination.paymentType === PaymentType.Lnurl &&
        activeInputRef.current === InputType.Phone
      ) {
        const identifier = wrappedDestination.validDestination.lnurlParams.identifier;
        const normalizedHandle = normalizeString(identifier);
        const hasConfirmedUsername =
          normalizeString(destinationState.confirmationUsernameType?.username) ===
            normalizedHandle && destinationState.unparsedDestination === rawInput;

        if (!contactHandleSet.has(normalizedHandle) && !hasConfirmedUsername) {
          dispatchDestinationStateAction({
            type: SendBitcoinActions.SetRequiresUsernameConfirmation,
            payload: {
              validDestination: wrappedDestination,
              unparsedDestination: rawInput,
              confirmationUsernameType: {
                type: 'new-username',
                username: identifier.includes('@') ? identifier.split('@')[0] : identifier,
              },
            },
          });
          return;
        }
      }

      dispatchDestinationStateAction({
        type: SendBitcoinActions.SetValid,
        payload: {
          validDestination: wrappedDestination,
          unparsedDestination: rawInput,
        },
      });
    },
    [
      navigation,
      accountDefaultWalletQuery,
      usernameAvailableQuery,
      dispatchDestinationStateAction,
      destinationState,
      contactHandleSet,
      myWalletIds,
      bitcoinNetwork,
      lnurlDomains,
      wallets,
      contacts,
      parseValidPhone,
      sdk,
      connectedAccountId,
      sparkNetwork,
      lnAddressHostname,
      displayCurrency,
    ],
  );

  const handleChangeText = useCallback(
    (newDestination: string) => {
      dispatchDestinationStateAction({
        type: SendBitcoinActions.SetUnparsedDestination,
        payload: { unparsedDestination: newDestination },
      });
      setGoToNextScreenWhenValid(false);
    },
    [dispatchDestinationStateAction, setGoToNextScreenWhenValid],
  );

  useEffect(() => {
    const filteredContacts = matchCheck('', allContacts, activeInputRef.current);
    setMatchingContacts(filteredContacts);
  }, [allContacts]);

  // every SetUnparsedDestination yields a new Entering state, so clearing the selection
  // while Entering matches doing it after each such commit
  if (destinationState.destinationState === DestinationState.Entering && selectedId !== '') {
    setSelectedId('');
  }

  useEffect(() => {
    if (!goToNextScreenWhenValid || destinationState.destinationState !== DestinationState.Valid) {
      return;
    }

    if (destinationState?.destination?.destinationDirection === DestinationDirection.Send) {
      // oxlint-disable-next-line react/set-state-in-effect -- clears the pending go-next flag alongside the navigation it guards; Valid arrives from async validation or the confirm modal's dispatch, so the effect is the one place both are seen committed
      setGoToNextScreenWhenValid(false);
      navigation.navigate('sendBitcoinDetails', {
        paymentDestination: destinationState.destination,
        sendingWalletId: route.params?.sendingWalletId,
      });
      return;
    }

    if (destinationState?.destination?.destinationDirection === DestinationDirection.Receive) {
      setGoToNextScreenWhenValid(false);
      navigation.navigate('redeemBitcoinDetail', {
        receiveDestination: destinationState.destination,
      });
    }
  }, [
    destinationState,
    goToNextScreenWhenValid,
    navigation,
    setGoToNextScreenWhenValid,
    route.params?.sendingWalletId,
  ]);

  // setTimeout here allows for the main JS thread to update the UI before the long validateDestination call
  const waitAndValidateDestination = useCallback(
    (input: string) => {
      const lookupId = lookupIdRef.current;
      setTimeout(() => validateDestination(input, lookupId), 0);
    },
    [validateDestination],
  );

  const initiateGoToNextScreen = useCallback(
    async (input: string) => {
      if (willInitiateValidation()) {
        setGoToNextScreenWhenValid(true);
        waitAndValidateDestination(input);
      }
    },
    [willInitiateValidation, waitAndValidateDestination],
  );

  const resetInput = useCallback(() => {
    reset();
    setDefaultPhoneInputInfo(null);
    setRawPhoneNumber('');
  }, [reset]);

  const onFocusedInput = useCallback(
    (inputType: TInputType) => {
      if (activeInputRef.current === inputType) return;
      activeInputRef.current = inputType;
      setActiveInput(inputType);
      resetInput();
    },
    [resetInput],
  );

  const processedPaymentRef = useRef<string | null>(null);

  useEffect(() => {
    if (route.params?.payment && route.params.payment !== processedPaymentRef.current) {
      processedPaymentRef.current = route.params.payment;
      const text = route.params.payment;
      const isPhoneNumberValid = parseValidPhone(text);
      if (isPhoneNumberValid?.isValid()) {
        onFocusedInput(InputType.Phone);
        // oxlint-disable-next-line react/set-state-in-effect -- reacts to a payment handed over through navigation route params; it must follow onFocusedInput's reset in the same pass, and route params have no event handler in this screen to move it into
        setRawPhoneNumber(isPhoneNumberValid.number);
        return;
      }
      onFocusedInput(InputType.Search);
      handleChangeText(route.params.payment);
      initiateGoToNextScreen(route.params.payment);
    }
  }, [
    route.params?.payment,
    initiateGoToNextScreen,
    handleChangeText,
    onFocusedInput,
    parseValidPhone,
  ]);

  useEffect(() => {
    // If we scan a QR code encoded with a payment url for a specific user e.g. https://{domain}/{username}
    // then we want to detect the username as the destination
    if (route.params?.username) {
      const text = route.params?.username;
      const isPhoneNumberValid = parseValidPhone(text);
      if (isPhoneNumberValid?.isValid()) {
        onFocusedInput(InputType.Phone);
        // oxlint-disable-next-line react/set-state-in-effect -- reacts to a username handed over through navigation route params (scanned payment URL); it must follow onFocusedInput's reset in the same pass, and route params have no event handler in this screen to move it into
        setRawPhoneNumber(isPhoneNumberValid.number);
        return;
      }
      onFocusedInput(InputType.Search);
      handleChangeText(route.params?.username);
    }
  }, [route.params?.username, handleChangeText, onFocusedInput, parseValidPhone]);

  const handleScanPress = useCallback(() => {
    setSelectedId('');
    navigation.setParams({ scanPressed: undefined });
    dispatchDestinationStateAction({
      type: SendBitcoinActions.SetUnparsedDestination,
      payload: { unparsedDestination: '' },
    });
    navigation.navigate('scanningQRCode');
  }, [dispatchDestinationStateAction, navigation]);

  useEffect(() => {
    if (route.params?.scanPressed) {
      // oxlint-disable-next-line react/set-state-in-effect -- reacts to the scan request the header sets through navigation route params; the press happens outside this screen, so there is no local event handler to move it into
      handleScanPress();
    }
  }, [route.params?.scanPressed, handleScanPress]);

  const EXPIRED_FIXTURE_INVOICE =
    'lnbcrt10u1p04uyqqpp5qqqsyqcyq5rqwzqfqqqsyqcyq5rqwzqfqqqsyqcyq5rqwzqfqypsdqvv4u8q6tjv4jqxqzpucqpf2z5lhuevq3d5lfjslgnfzr4377m5qxp0s66ltk7j96n65nxz4xkspvsjse4ywgnxlfr6ex0ymze2r23yht0g08z5l0sjmml2ukqcmxsqjl0lae';
  const FRACTIONAL_FIXTURE_INVOICE =
    'lnbcrt10005n1p4jy3shpp5qqqsyqcyq5rqwzqfqqqsyqcyq5rqwzqfqqqsyqcyq5rqwzqfqyzqdqsveexzcm5d9hkuctvxqxfvcqcqcqpfmmygmt43akpdfpjedhcr3q3g9hf2et9ze9k7k3pzqpurunwtn5c3wnps6vvgscsqex3d6x2yns5mgj54u84t36klhchpdch8l4x7gagpr0hrvd';
  const OVER_BALANCE_FIXTURE_INVOICE =
    'lnbcrt5m1p4j9n9jpp5qqqsyqcyq5rqwzqfqqqsyqcyq5rqwzqfqqqsyqcyq5rqwzqfqypqdpqfamx2u3qvfskcctwvdjjqenf0p682un9xqxfvcqcqcqpf8djlfmlxd5dmqsr25ph6hlygjtjf05jqeapjnfslq0r95zdhkl0kzjr4haaf48dd9vxcuf367ekwss6eepzs75sxy9dujp7jzersqyqpjzgtck';

  const readClipboardWithDevScenario = async (): Promise<string> => {
    if (__DEV__) {
      const scenario = getDevScenario();
      if (scenario === 'send:clipboard:error') throw new Error('Clipboard unavailable');
      if (scenario === 'send:clipboard:invalid') return 'not-a-valid-destination';
      if (scenario === 'send:clipboard:invalid-amount')
        return 'bitcoin:bcrt1qw508d6qejxtdg4y5r3zarvary0c5xw7kygt080?amount=-5';
      if (scenario === 'send:clipboard:expired') return EXPIRED_FIXTURE_INVOICE;
      if (scenario === 'send:clipboard:fractional') return FRACTIONAL_FIXTURE_INVOICE;
      if (scenario === 'send:clipboard:over-balance') return OVER_BALANCE_FIXTURE_INVOICE;
      if (scenario === 'send:lnurl:no-comment') return 'alice@example.com';
      if (
        scenario?.startsWith('send:fee-') ||
        scenario?.startsWith('send:onchain-fee:') ||
        scenario?.startsWith('send:outcome:') ||
        scenario?.startsWith('send:payment-') ||
        scenario === 'send:own-address' ||
        scenario === 'send:conversion-min-unknown'
      )
        return 'bcrt1qw508d6qejxtdg4y5r3zarvary0c5xw7kygt080';
      if (scenario?.startsWith('send:clipboard:')) return scenario.slice('send:clipboard:'.length);
    }
    return Clipboard.getString();
  };

  const handlePaste = useCallback(async () => {
    if (destinationState.destinationState === DestinationState.Validating) return;
    onFocusedInput(InputType.Search);
    try {
      const clipboard = (await readClipboardWithDevScenario()).trim();
      updateMatchingContacts(clipboard);
      dispatchDestinationStateAction({
        type: SendBitcoinActions.SetUnparsedPastedDestination,
        payload: {
          unparsedDestination: clipboard,
        },
      });
      if (willInitiateValidation()) {
        waitAndValidateDestination(clipboard);
      }
    } catch (err) {
      reportError('send-bitcoin-destination', err);
      toastShow({
        type: 'error',
        message: (translations) => translations.SendBitcoinDestinationScreen.clipboardError(),
        LL,
      });
    }
  }, [
    destinationState.destinationState,
    dispatchDestinationStateAction,
    onFocusedInput,
    updateMatchingContacts,
    willInitiateValidation,
    waitAndValidateDestination,
    LL,
  ]);

  const handleContactPress = useCallback(
    async (item: UserContact) => {
      if (destinationState.destinationState === DestinationState.Validating) return;
      const handle = item?.handle?.trim() ?? '';
      const displayHandle = toContactAddress(handle, lnAddressHostname);
      /**
       * parse the raw handle: a phone contact should enter the phone flow, but a
       * handle that is already a lightning address never should, even when its
       * local part looks like a phone number
       */
      const parsePhone = parseValidPhone(handle);

      if (parsePhone?.isValid() && activeInputRef.current === InputType.Search) {
        onFocusedInput(InputType.Phone);
      }
      updateMatchingContacts(handle);
      handleSelection(item.id);

      if (activeInputRef.current === InputType.Phone) {
        setKeepCountryCode(false);
        const international = parsePhone?.number;
        dispatchDestinationStateAction({
          type: SendBitcoinActions.SetUnparsedDestination,
          payload: { unparsedDestination: international || displayHandle },
        });
        initiateGoToNextScreen(international || displayHandle);

        setRawPhoneNumber(international || displayHandle);

        setTimeout(() => {
          setKeepCountryCode(true);
        }, 100);
        return;
      }

      dispatchDestinationStateAction({
        type: SendBitcoinActions.SetUnparsedDestination,
        payload: { unparsedDestination: displayHandle },
      });
      initiateGoToNextScreen(displayHandle);
    },
    [
      destinationState.destinationState,
      dispatchDestinationStateAction,
      lnAddressHostname,
      parseValidPhone,
      onFocusedInput,
      updateMatchingContacts,
      handleSelection,
      initiateGoToNextScreen,
      setKeepCountryCode,
      setRawPhoneNumber,
    ],
  );

  const isDestinationError = useDestinationErrorFeedback(destinationState.destinationState);

  const inputContainerStyle = useMemo(() => {
    if (isDestinationError) return styles.errorInputContainer;
    switch (destinationState.destinationState) {
      case DestinationState.Validating:
        return styles.enteringInputContainer;
      case DestinationState.RequiresUsernameConfirmation:
        return styles.warningInputContainer;
      case DestinationState.Valid:
        if (!destinationState.confirmationUsernameType) {
          return styles.validInputContainer;
        }
        return styles.warningInputContainer;
      default:
        return {};
    }
  }, [
    isDestinationError,
    destinationState.destinationState,
    destinationState.confirmationUsernameType,
    styles,
  ]);

  if (isSelfCustodial && !isWalletReady) {
    const isOfflineOrError =
      activeWallet.status === ActiveWalletStatus.Error ||
      activeWallet.status === ActiveWalletStatus.Unavailable;

    return (
      <Screen>
        <View style={styles.sendBitcoinDestinationContainer}>
          {isOfflineOrError ? (
            <Text style={styles.offlineText}>{LL.SendBitcoinScreen.walletOffline()}</Text>
          ) : (
            <ActivityIndicator size="large" />
          )}
        </View>
      </Screen>
    );
  }

  return (
    <Screen keyboardOffset="navigationHeader" keyboardShouldPersistTaps="handled">
      <ConfirmDestinationModal
        destinationState={destinationState}
        dispatchDestinationStateAction={dispatchDestinationStateAction}
      />
      <View style={styles.sendBitcoinDestinationContainer}>
        <View
          style={[
            styles.fieldBackground,
            activeInput === InputType.Search && inputContainerStyle,
            activeInput === InputType.Phone && styles.disabledInput,
          ]}
          onStartShouldSetResponder={() => activeInputRef.current !== InputType.Search}
          onResponderRelease={() => onFocusedInput(InputType.Search)}
        >
          <SearchBar
            maxFontSizeMultiplier={MAX_FONT_SIZE_MULTIPLIER}
            {...labelledTestProps(LL.SendBitcoinScreen.placeholder())}
            placeholder={LL.SendBitcoinScreen.placeholder()}
            InputComponent={SingleLinePlaceholderInput}
            {...{ fieldRef: destinationFieldRef }}
            value={activeInput === InputType.Search ? destinationState.unparsedDestination : ''}
            onFocus={() => onFocusedInput(InputType.Search)}
            onChangeText={(text) => {
              onFocusedInput(InputType.Search);
              handleChangeText(text);
              updateMatchingContacts(text);
            }}
            onSubmitEditing={() =>
              willInitiateValidation() &&
              waitAndValidateDestination(destinationState.unparsedDestination)
            }
            platform="default"
            showLoading={false}
            containerStyle={[styles.searchBarContainer]}
            inputContainerStyle={styles.searchBarInputContainerStyle}
            inputStyle={styles.searchBarText}
            // biome-ignore lint/complexity/noUselessFragments: an empty element keeps SearchBar's left icon container (and its margin); null would drop it and shift the layout
            searchIcon={<></>}
            autoCapitalize="none"
            autoCorrect={false}
            clearIcon={false}
          />
          {destinationState.unparsedDestination && activeInput === InputType.Search ? (
            <TouchableOpacity
              onPress={resetInput}
              style={styles.iconContainer}
              accessibilityLabel={LL.Accessibility.clear()}
            >
              <BlinkIcon name="close" size={24} color={styles.icon.color} />
            </TouchableOpacity>
          ) : (
            <TouchableOpacity onPress={handlePaste}>
              <View style={styles.iconContainer}>
                <Text color={colors.accent} type="p2" bold>
                  {LL.common.paste()}
                </Text>
              </View>
            </TouchableOpacity>
          )}
        </View>
        {activeInput === InputType.Search ? (
          <DestinationInformation destinationState={destinationState} />
        ) : (
          <View style={styles.spacerStyle} />
        )}
        <PhoneInputSection
          rawPhoneNumber={rawPhoneNumber}
          setRawPhoneNumber={setRawPhoneNumber}
          activeInputRef={activeInputRef}
          activeInput={activeInput}
          destinationState={destinationState}
          onFocusedInput={onFocusedInput}
          parseValidPhone={parseValidPhone}
          updateMatchingContacts={updateMatchingContacts}
          willInitiateValidation={willInitiateValidation}
          waitAndValidateDestination={waitAndValidateDestination}
          resetInput={resetInput}
          setDefaultPhoneInputInfo={setDefaultPhoneInputInfo}
          inputContainerStyle={inputContainerStyle}
          matchingContacts={matchingContacts}
          keepCountryCode={keepCountryCode}
          setKeepCountryCode={setKeepCountryCode}
          dispatchDestinationStateAction={dispatchDestinationStateAction}
          defaultPhoneInputInfo={defaultPhoneInputInfo}
          handleChangeText={handleChangeText}
        />
        <FlatList
          style={styles.flatList}
          contentContainerStyle={styles.flatListContainer}
          data={matchingContacts}
          extraData={selectedId}
          ListEmptyComponent={ListEmptyContent}
          renderItem={({ item, index }) => {
            const handle = item?.handle?.trim() ?? '';
            const displayHandle = toContactAddress(handle, lnAddressHostname);

            return (
              <View
                style={[
                  styles.listContainer,
                  item.id === selectedId && styles.listContainerSelected,
                ]}
              >
                <ListItem
                  key={item.handle}
                  style={[]}
                  containerStyle={[
                    matchingContacts.length > 1 &&
                      matchingContacts.length > index + 1 &&
                      styles.listItemContainer,
                    styles.listItemContainerBase,
                  ]}
                  onPress={() => handleContactPress(item)}
                >
                  <BlinkIcon name={'user'} size={20} />
                  <ListItem.Content>
                    <ListItem.Title style={styles.itemText} numberOfLines={1} ellipsizeMode="tail">
                      {displayHandle}
                    </ListItem.Title>
                  </ListItem.Content>
                </ListItem>
              </View>
            );
          }}
          keyExtractor={(item) => item.handle}
        />
        <View style={styles.buttonContainer}>
          <BlinkPrimaryButton
            title={
              destinationState.unparsedDestination
                ? LL.common.next()
                : LL.SendBitcoinScreen.destinationRequired()
            }
            loading={destinationState.destinationState === DestinationState.Validating}
            disabled={
              isDestinationError ||
              !destinationState.unparsedDestination ||
              (activeInput === InputType.Phone && rawPhoneNumber === '')
            }
            onPress={() => initiateGoToNextScreen(destinationState.unparsedDestination)}
          />
        </View>
      </View>
    </Screen>
  );
};

export default SendBitcoinDestinationScreen;

interface PhoneInputSectionProps {
  rawPhoneNumber: string;
  setRawPhoneNumber: (value: string) => void;
  activeInputRef: React.MutableRefObject<TInputType>;
  activeInput: TInputType;
  destinationState: SendBitcoinDestinationState;
  onFocusedInput: (inputType: TInputType) => void;
  parseValidPhone: (input: string) => PhoneNumber | null;
  updateMatchingContacts: (newSearchText: string) => void;
  willInitiateValidation: () => boolean;
  waitAndValidateDestination: (input: string) => void;
  keepCountryCode: boolean;
  setKeepCountryCode: (value: boolean) => void;
  dispatchDestinationStateAction: React.Dispatch<SendBitcoinDestinationAction>;
  resetInput: () => void;
  setDefaultPhoneInputInfo: (info: PhoneInputInfo | null) => void;
  inputContainerStyle?: object;
  matchingContacts: UserContact[];
  defaultPhoneInputInfo: PhoneInputInfo | null;
  handleChangeText: (newDestination: string) => void;
}

const PhoneInputSection: React.FC<PhoneInputSectionProps> = ({
  rawPhoneNumber,
  setRawPhoneNumber,
  activeInputRef,
  activeInput,
  destinationState,
  onFocusedInput,
  parseValidPhone,
  updateMatchingContacts,
  willInitiateValidation,
  waitAndValidateDestination,
  keepCountryCode,
  setKeepCountryCode,
  dispatchDestinationStateAction,
  resetInput,
  setDefaultPhoneInputInfo,
  inputContainerStyle,
  matchingContacts,
  defaultPhoneInputInfo,
  handleChangeText,
}) => {
  const styles = usestyles();
  const {
    theme: { colors },
  } = useTheme();
  const { LL } = useI18nContext();

  const handlePastePhone = useCallback(async () => {
    if (destinationState.destinationState === DestinationState.Validating) return;
    onFocusedInput(InputType.Phone);
    setKeepCountryCode(false);

    try {
      const clipboardValue = await Clipboard.getString();
      const clipboardPhoneNumber = sanitizePhoneNumber(clipboardValue);

      const parsed = parseValidPhone(clipboardPhoneNumber);
      const parseNumber = parsed?.isValid() ? parsed.number : clipboardPhoneNumber;

      updateMatchingContacts(parseNumber);
      dispatchDestinationStateAction({
        type: SendBitcoinActions.SetUnparsedPastedDestination,
        payload: {
          unparsedDestination: parseNumber,
        },
      });

      if (willInitiateValidation()) {
        waitAndValidateDestination(parseNumber);
        setRawPhoneNumber(parseNumber);
      }
      setTimeout(() => {
        setKeepCountryCode(true);
      }, 100);
    } catch (err) {
      reportError('send-bitcoin-destination', err);
      toastShow({
        type: 'error',
        message: (translations) => translations.SendBitcoinDestinationScreen.clipboardError(),
        LL,
      });
    }
  }, [
    destinationState.destinationState,
    onFocusedInput,
    parseValidPhone,
    updateMatchingContacts,
    willInitiateValidation,
    waitAndValidateDestination,
    LL,
    setRawPhoneNumber,
    dispatchDestinationStateAction,
    setKeepCountryCode,
  ]);

  useEffect(() => {
    if (!defaultPhoneInputInfo) return;
    if (activeInputRef.current === InputType.Search) return;

    const { rawPhoneNumber } = defaultPhoneInputInfo;

    /** A number already handed over stays while the field only rewrites it, as a paste does.
     *  Once the field holds another one, digits or country, the check in flight is dropped. */
    const isNumberHandedOver =
      destinationState.destinationState === DestinationState.Validating ||
      destinationState.destinationState === DestinationState.Pasting;
    const handedOverNumber = parseValidPhone(destinationState.unparsedDestination)?.number;
    const isSameNumber = parseValidPhone(rawPhoneNumber)?.number === handedOverNumber;
    if (isNumberHandedOver && isSameNumber) return;

    const rawInput = `+${defaultPhoneInputInfo?.countryCallingCode}${rawPhoneNumber}`;

    handleChangeText(rawInput);
    updateMatchingContacts(rawPhoneNumber);

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [defaultPhoneInputInfo, handleChangeText, updateMatchingContacts]);

  useEffect(() => {
    if (!rawPhoneNumber) return;
    if (activeInputRef.current === InputType.Search) return;
    if (
      destinationState.destinationState === DestinationState.Validating ||
      destinationState.destinationState === DestinationState.Pasting ||
      destinationState.destinationState === DestinationState.Entering
    ) {
      const parse = parseValidPhone(rawPhoneNumber);
      if (
        parse?.isValid() &&
        rawPhoneNumber.includes(`+${defaultPhoneInputInfo?.countryCallingCode}`)
      ) {
        const phoneNumberWithoutArea = rawPhoneNumber.replace(
          `+${defaultPhoneInputInfo?.countryCallingCode}`,
          '',
        );
        setRawPhoneNumber(phoneNumberWithoutArea);
      }
    }
  }, [
    rawPhoneNumber,
    defaultPhoneInputInfo,
    destinationState.destinationState,
    parseValidPhone,
    setRawPhoneNumber,
    activeInputRef,
  ]);

  return (
    <>
      <View style={styles.textSeparator}>
        <View style={styles.line} />
        <View style={styles.textInformationWrapper}>
          <Text style={styles.textInformation}>{LL.SendBitcoinScreen.orBySMS()}</Text>
        </View>
      </View>
      <View
        onStartShouldSetResponder={() => activeInputRef.current !== InputType.Phone}
        onResponderRelease={() => onFocusedInput(InputType.Phone)}
      >
        <PhoneInput
          rightIcon={
            rawPhoneNumber && activeInput === InputType.Phone ? (
              <TouchableOpacity onPress={resetInput} accessibilityLabel={LL.Accessibility.clear()}>
                <BlinkIcon name="close" size={24} color={colors.accent} />
              </TouchableOpacity>
            ) : (
              <TouchableOpacity onPress={handlePastePhone}>
                <Text color={colors.accent} type="p2" bold>
                  {LL.common.paste()}
                </Text>
              </TouchableOpacity>
            )
          }
          onChangeText={(text) => {
            onFocusedInput(InputType.Phone);
            setRawPhoneNumber(sanitizePhoneNumber(text));
          }}
          onChangeInfo={(e) => {
            setDefaultPhoneInputInfo(e);
          }}
          value={activeInput === InputType.Phone ? rawPhoneNumber : ''}
          isDisabled={activeInput === InputType.Search}
          onFocus={() => onFocusedInput(InputType.Phone)}
          onSubmitEditing={() =>
            willInitiateValidation() &&
            waitAndValidateDestination(destinationState.unparsedDestination)
          }
          inputContainerStyle={activeInput === InputType.Phone && inputContainerStyle}
          bgColor={colors.surfacePressed}
          keepCountryCode={keepCountryCode}
        />
      </View>
      {activeInput === InputType.Phone ? (
        <DestinationInformation destinationState={destinationState} />
      ) : (
        <View style={styles.spacerStyle} />
      )}
      {matchingContacts.length > 0 && (
        <View style={[styles.textSeparator, styles.lastInfoTextStyle]}>
          <View style={styles.line} />
          <View style={styles.textInformationWrapper}>
            <Text style={styles.textInformation}>{LL.SendBitcoinScreen.orSaved()}</Text>
          </View>
        </View>
      )}
    </>
  );
};

const usestyles = makeStyles(({ colors }) => ({
  sendBitcoinDestinationContainer: {
    padding: 20,
    flex: 1,
  },
  offlineText: {
    textAlign: 'center',
    marginTop: 40,
    fontSize: 16,
    color: colors.error,
    paddingHorizontal: 20,
  },
  fieldBackground: {
    flexDirection: 'row',
    overflow: 'hidden',
    backgroundColor: colors.surfacePressed,
    borderRadius: radius.default,
    borderColor: colors.transparent,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
    height: 60,
  },
  enteringInputContainer: {},
  errorInputContainer: {
    borderColor: colors.error,
    borderWidth: 1,
  },
  validInputContainer: {
    borderColor: colors.success,
    borderWidth: 1,
  },
  warningInputContainer: {
    borderColor: colors.warning,
    borderWidth: 1,
  },
  buttonContainer: {
    marginTop: 26,
    flex: 0,
    justifyContent: 'flex-end',
  },
  input: {
    flex: 1,
    paddingHorizontal: 12,
    color: colors.textOnBackground,
  },
  fieldTitleText: {
    color: colors.textSecondary,
    fontFamily: fonts.bold,
    marginBottom: groupTitleGap,
  },
  iconContainer: {
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  searchBarContainer: {
    flex: 1,
    backgroundColor: colors.transparent,
    borderBottomColor: colors.transparent,
    borderTopColor: colors.transparent,
    padding: 0,
  },
  searchBarInputContainerStyle: {
    backgroundColor: colors.transparent,
    marginLeft: -10,
  },
  searchBarText: {
    color: colors.textOnBackground,
    fontFamily: fonts.regular,
    textDecorationLine: 'none',
  },
  icon: {
    color: colors.accent,
  },
  activityIndicatorContainer: {
    alignItems: 'center',
    flex: 1,
    justifyContent: 'center',
  },
  emptyListNoContacts: {
    marginHorizontal: 12,
    marginTop: 32,
  },
  emptyListText: {
    fontSize: 18,
    marginTop: 30,
    textAlign: 'center',
    color: colors.textOnBackground,
  },
  emptyListTitle: {
    color: colors.warning,
    fontSize: 24,
    fontFamily: fonts.bold,
    textAlign: 'center',
  },
  itemContainer: {
    backgroundColor: colors.backgroundDefault,
  },
  itemText: { color: colors.textOnBackground },
  textSeparator: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 35,
    marginBottom: 40,
  },
  lastInfoTextStyle: {
    marginBottom: 30,
  },
  line: {
    backgroundColor: colors.neutral,
    height: 1,
    borderRadius: 10,
    flex: 1,
    position: 'relative',
  },
  textInformationWrapper: {
    backgroundColor: colors.backgroundDefault,
    paddingHorizontal: 20,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
    position: 'absolute',
    zIndex: 1,
  },
  textInformation: {
    color: colors.textSecondary,
    textAlign: 'center',
    fontSize: 16,
  },
  disabledInput: { opacity: 0.6 },
  borderFocusedInput: {
    borderColor: colors.success,
    borderWidth: 1,
    borderBottomWidth: 1,
  },
  spacerStyle: {
    marginTop: 5,
  },
  flatList: {
    flex: 1,
    marginHorizontal: -30,
  },
  flatListContainer: {},
  listContainer: {
    borderColor: colors.transparent,
    borderWidth: 1,
    marginHorizontal: 32,
    borderRadius: radius.default,
    overflow: 'hidden',
  },
  listContainerSelected: {
    borderColor: colors.accent,
    backgroundColor: colors.surfacePressed,
  },
  listItemContainer: {
    borderColor: colors.neutral,
    borderBottomWidth: 1,
  },
  listItemContainerBase: {
    marginHorizontal: -5,
    backgroundColor: colors.transparent,
  },
}));
