import { gql } from '@apollo/client';
import { BlinkIcon } from '@app/components/atomic/blink-icon';
import { BlinkPrimaryButton } from '@app/components/atomic/blink-primary-button';
import { useEqualPillWidth } from '@app/components/atomic/currency-pill/use-equal-pill-width';
import { CurrencyInput } from '@app/components/currency-input';
import { PERCENTAGE_OPTIONS, PercentageSelector } from '@app/components/percentage-selector';
import { Screen } from '@app/components/screen';
import { AmountInputScreen, ConvertInputType } from '@app/components/transfer-amount-input';
import { WalletAmountRow, WalletToggleButton } from '@app/components/wallet-selector';
import { getDevScenario } from '@app/config/dev-scenario';
import {
  useConversionScreenQuery,
  useRealtimePriceQuery,
  WalletCurrency,
} from '@app/graphql/generated';
import { getBtcWallet, getUsdWallet } from '@app/graphql/wallets-utils';
import { useActiveWallet } from '@app/hooks/use-active-wallet';
import { useDisplayCurrency } from '@app/hooks/use-display-currency';
import { useI18nContext } from '@app/i18n/i18n-react';
import type { RootStackParamList } from '@app/navigation/stack-param-lists';
import { cappedFontScale } from '@app/rne-theme/text-scaling';
import {
  type DrainConversionReturn,
  useConsumeDrainConversionArmed,
} from '@app/screens/conversion-flow/drain-conversion';
import {
  type InputField,
  type InputValues,
  useConvertMoneyDetails,
} from '@app/screens/conversion-flow/use-convert-money-details';
import { useNonCustodialConversionLimits } from '@app/self-custodial/hooks';
import {
  CARD,
  type CardCurrency,
  DisplayCurrency,
  lessThan,
  type MoneyAmount,
  toDisplayAmount,
  toWalletAmount,
  toWalletMoneyAmount,
  type WalletOrDisplayCurrency,
} from '@app/types/amounts';
import { convertDirectionFromCurrency } from '@app/types/payment';
import type { InputRef } from '@app/types/themed-input.types';
import { AccountType } from '@app/types/wallet';
import { haptics } from '@app/utils/haptics';
import { testProps } from '@app/utils/testProps';
import {
  type NavigationProp,
  type RouteProp,
  useNavigation,
  useRoute,
} from '@react-navigation/native';
import { makeStyles, Text, useTheme } from '@rn-vui/themed';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Easing, View } from 'react-native';
import { BTC_SUFFIX, findBtcSuffixIndex } from './btc-format';
import {
  type TransferCard,
  type TransferWallet,
  useConversionFormatting,
  useConversionOverlayFocus,
  useInitialTransferFocus,
  useLastTransferChoice,
  useSelfCustodialConversionGuard,
  useSyncedInputValues,
  useTransferAccess,
  useTransferSides,
  useTransferWallets,
} from './hooks';
import { resolveInitialTransferInput } from './initial-transfer-input';
import { transferSideSwitch } from './transfer-side-switch';

gql`
  query conversionScreen {
    me {
      id
      defaultAccount {
        id
        wallets {
          id
          balance
          walletCurrency
        }
      }
    }
  }
`;

const placeholderOf = (wallet: TransferWallet) =>
  wallet.walletCurrency === WalletCurrency.Usd ? '$0' : `0 ${BTC_SUFFIX}`;

type BalanceFormatters = Pick<
  ReturnType<typeof useDisplayCurrency>,
  'displayCurrency' | 'formatMoneyAmount' | 'moneyAmountToDisplayCurrencyString'
>;

/** A balance as its row shows it, with its display-currency equivalent unless a dollar
 *  amount would only repeat itself. */
const balanceTextsOf = (
  balance: MoneyAmount<WalletCurrency>,
  { displayCurrency, formatMoneyAmount, moneyAmountToDisplayCurrencyString }: BalanceFormatters,
) => {
  const isDollarShownInDollars =
    balance.currency === WalletCurrency.Usd && displayCurrency === WalletCurrency.Usd;
  const secondary = isDollarShownInDollars
    ? null
    : moneyAmountToDisplayCurrencyString({ moneyAmount: balance });
  return { primary: formatMoneyAmount({ moneyAmount: balance }), secondary };
};

const ANIMATION_CONFIG = {
  duration: 120,
  easing: Easing.inOut(Easing.quad),
  useNativeDriver: false,
};

/** The whole-balance percentage, as the last of the on-screen chips; the migration prefill
 *  drives it the same way tapping that chip does. */
const FULL_BALANCE_PERCENTAGE = 100;

/** The form's identity for a Transfer between the wallets, with no destination fixed. */
const BETWEEN_WALLETS = 'betweenWallets';

export const ConversionDetailsScreen = () => {
  const route = useRoute<RouteProp<RootStackParamList, 'conversionDetails'>>();
  const armedDrain = useConsumeDrainConversionArmed();
  /** A drain asks for no destination: once a link turned its Transfer into one into the
   *  Card Balance, the drain is left behind for good, so a later link to the usual
   *  Transfer on the same screen opens it empty rather than draining again. */
  const [isDrainLeft, setIsDrainLeft] = useState(false);
  const keptDrain = isDrainLeft ? null : armedDrain;
  const {
    card,
    destination,
    isDrainConversion,
    isDollarBalanceOffered,
    isRefused,
    isPending,
    isCardUnknown,
    retryCardLookup,
  } = useTransferAccess({
    requestedDestination: route.params?.destination,
    isDrainArmed: keptDrain !== null,
  });
  const drainConversion = isDrainConversion ? keptDrain : null;
  /** Set in the very render the card's form takes over in, so the drain is never kept
   *  past it. */
  const isDrainLeftNow = destination === CARD && !isDrainLeft;
  if (isDrainLeftNow) setIsDrainLeft(true);

  if (isCardUnknown) return <ConversionDetailsCardUnknown onRetry={retryCardLookup} />;

  /** The `convert:region-pending` dev scenario holds the region verdict as pending. */
  const isRegionPendingInDev = __DEV__ && getDevScenario() === 'convert:region-pending';
  if (isRegionPendingInDev) return <ConversionDetailsRegionPending />;

  /** A refusal is already navigating the user away, so there is nothing to render. */
  if (isRefused) return null;

  /** The wait is not a refusal, and this screen is reachable by routes other than the home
   *  transfer button, which hides itself while pending. Rendering nothing here would leave
   *  a deep-linked user on an empty area under the header until the verdict lands. */
  if (isPending) return <ConversionDetailsRegionPending />;

  /** A Transfer asked for another destination than the one on screen, as Add funds over
   *  a Transfer already open, starts its form over for it: never with that one's
   *  balances or amount. */
  return (
    <ConversionDetailsScreenContent
      key={destination ?? BETWEEN_WALLETS}
      drainConversion={drainConversion}
      card={card}
      destination={destination}
      isDollarBalanceOffered={isDollarBalanceOffered}
    />
  );
};

const ConversionDetailsRegionPending = () => {
  const styles = useStyles(false);
  const {
    theme: { colors },
  } = useTheme();

  return (
    <Screen preset="fixed">
      <View style={styles.regionPendingContainer}>
        <ActivityIndicator
          size="large"
          color={colors.accent}
          {...testProps('conversion-details-region-pending')}
        />
      </View>
    </Screen>
  );
};

/** Add funds asked for the card, and blink-card's card lookup failed. */
const ConversionDetailsCardUnknown = ({ onRetry }: { onRetry: () => Promise<void> }) => {
  const styles = useStyles(false);
  const { LL } = useI18nContext();
  /** The lookup shows no wait of its own while it's asked again. */
  const [isRetrying, setIsRetrying] = useState(false);

  const retry = async () => {
    setIsRetrying(true);
    await onRetry();
    setIsRetrying(false);
  };

  return (
    <Screen preset="fixed">
      <View style={styles.cardUnknownContainer}>
        <Text type="p1" style={styles.cardUnknownText}>
          {LL.CardFlow.CardBalanceTransfer.cardUnknown()}
        </Text>
        <BlinkPrimaryButton
          title={LL.common.tryAgain()}
          onPress={retry}
          loading={isRetrying}
          {...testProps('conversion-details-card-retry')}
        />
      </View>
    </Screen>
  );
};

type ConversionDetailsScreenContentProps = {
  drainConversion: DrainConversionReturn | null;
  card: TransferCard | undefined;
  destination: CardCurrency | undefined;
  isDollarBalanceOffered: boolean;
};

const ConversionDetailsScreenContent = ({
  drainConversion,
  card,
  destination,
  isDollarBalanceOffered,
}: ConversionDetailsScreenContentProps) => {
  const isDrainConversion = drainConversion !== null;
  const {
    theme: { colors },
  } = useTheme();

  const navigation = useNavigation<NavigationProp<RootStackParamList, 'conversionDetails'>>();

  useRealtimePriceQuery({ fetchPolicy: 'network-only' });

  const { isSelfCustodial, isReady, accountType, wallets: activeWallets } = useActiveWallet();
  const isSelfCustodialBooting = accountType === AccountType.SelfCustodial && !isReady;

  const { data } = useConversionScreenQuery({
    fetchPolicy: 'cache-and-network',
    returnPartialData: true,
    skip: isSelfCustodial,
  });

  const { LL } = useI18nContext();
  const formatters = useDisplayCurrency();
  const { formatMoneyAmount, getCurrencySymbol, displayCurrency } = formatters;
  const styles = useStyles(displayCurrency !== WalletCurrency.Usd);

  const selfCustodialWalletsForConvert = useMemo(() => {
    if (!isSelfCustodial) return null;
    const selfCustodialBtc = activeWallets.find((w) => w.walletCurrency === WalletCurrency.Btc);
    const selfCustodialUsd = activeWallets.find((w) => w.walletCurrency === WalletCurrency.Usd);
    if (!selfCustodialBtc || !selfCustodialUsd) return null;
    return {
      btc: {
        id: selfCustodialBtc.id,
        balance: selfCustodialBtc.balance.amount,
        walletCurrency: selfCustodialBtc.walletCurrency,
      },
      usd: {
        id: selfCustodialUsd.id,
        balance: selfCustodialUsd.balance.amount,
        walletCurrency: selfCustodialUsd.walletCurrency,
      },
    };
  }, [isSelfCustodial, activeWallets]);

  const btcWallet =
    selfCustodialWalletsForConvert?.btc ?? getBtcWallet(data?.me?.defaultAccount?.wallets);
  const usdWallet =
    selfCustodialWalletsForConvert?.usd ?? getUsdWallet(data?.me?.defaultAccount?.wallets);

  const { openingChoice, saveChoice } = useLastTransferChoice();
  const { transferWallets, balances, balanceAmounts, initialWallets, isDirectionFixed } =
    useTransferWallets({
      btcWallet,
      usdWallet,
      card,
      destination,
      isDollarBalanceOffered,
      isDrainConversion,
      lastFromCurrency: openingChoice.fromCurrency,
    });

  const {
    fromWallet,
    toWallet,
    setWallets,
    settlementSendAmount,
    setMoneyAmount,
    convertMoneyAmount,
    isValidAmount,
    moneyAmount,
    canToggleWallet,
    toggleWallet,
  } = useConvertMoneyDetails<TransferWallet>(initialWallets);
  const { saveSource } = useTransferSides({
    transferWallets,
    fromWallet,
    toWallet,
    setWallets,
    saveChoice,
  });

  const convertDirection =
    isSelfCustodial && fromWallet
      ? convertDirectionFromCurrency(fromWallet.walletCurrency)
      : undefined;
  const { limits: selfCustodialConversionLimits, error: selfCustodialLimitsError } =
    useNonCustodialConversionLimits(convertDirection);
  const selfCustodialMinFromAmount = isSelfCustodial
    ? (selfCustodialConversionLimits?.minFromAmount ?? null)
    : null;
  const selfCustodialLimitsUnavailable = isSelfCustodial && selfCustodialLimitsError !== null;

  const conversionGuard = useSelfCustodialConversionGuard({
    fromCurrency: fromWallet?.walletCurrency,
    amountInSourceCurrency: settlementSendAmount?.amount ?? 0,
    fromWalletBalance: fromWallet?.balance,
    enabled: isSelfCustodial,
  });
  const quoteBlocking = conversionGuard.blockingReason !== null;

  const [focusedInputValues, setFocusedInputValues] = useState<InputField | null>(null);
  const [initialAmount, setInitialAmount] = useState<MoneyAmount<WalletOrDisplayCurrency>>();
  const [inputFormattedValues, setInputFormattedValues] = useState<InputValues | null>(null);
  const { inputValues, setInputValues } = useSyncedInputValues({
    fromWallet,
    toWallet,
    initialCurrencyInput: {
      currencyInput: {
        id: ConvertInputType.CURRENCY,
        currency: DisplayCurrency,
        amount: toDisplayAmount({ amount: 0, currencyCode: displayCurrency }),
        isFocused: false,
        formattedAmount: '',
      },
      formattedAmount: '',
    },
  });

  const [isTyping, setIsTyping] = useState(false);
  const [typingInputId, setTypingInputId] = useState<InputField['id'] | null>(null);
  const [lockFormattingInputId, setLockFormattingInputId] = useState<InputField['id'] | null>(null);

  const [uiLocked, setUiLocked] = useState(false);
  const [overlaysReady, setOverlaysReady] = useState(false);
  const [loadingPercent, setLoadingPercent] = useState<number | null>(null);
  const [selectedPercent, setSelectedPercent] = useState<number | null>(null);
  const pillLabels = useMemo(
    () => ({ BTC: LL.common.bitcoin(), USD: LL.common.dollar(), CARD: LL.common.card() }),
    [LL.common],
  );
  const { widthStyle: pillWidthStyle, onPillLayout } = useEqualPillWidth({
    labels: pillLabels,
  });

  const fromInputRef = useRef<InputRef | null>(null);
  const toInputRef = useRef<InputRef | null>(null);
  const currencyInputRef = useRef<InputRef | null>(null);
  const toggleInitiated = useRef(false);
  /** Mirrors toggleInitiated for rendering; both are set and cleared together. */
  const [isToggleRecalculating, setIsToggleRecalculating] = useState(false);
  const pendingFocusId = useRef<ConvertInputType | null>(null);
  useEffect(() => {
    const timer = setTimeout(() => {
      setOverlaysReady(true);
    }, 50);
    return () => clearTimeout(timer);
  }, []);

  const { renderValue, caretSelectionFor } = useConversionFormatting({
    inputValues,
    inputFormattedValues,
    isTyping,
    typingInputId,
    lockFormattingInputId,
    displayCurrency: displayCurrency as DisplayCurrency,
    getCurrencySymbol,
  });

  const { handleInputPress, focusPhysically } = useConversionOverlayFocus({
    uiLocked,
    lockFormattingInputId,
    setLockFormattingInputId,
    setIsTyping,
    inputFormattedValues,
    inputValues,
    renderValue,
    fromInputRef,
    toInputRef,
    setFocusedInputValues,
  });
  const pillContainerStyle = pillWidthStyle;

  const isCurrencyVisible = displayCurrency !== WalletCurrency.Usd;
  /** The input that takes focus once the overlays are ready. Its highlight is drawn from the
   *  first render, so the card doesn't change style a few frames after it appears. */
  const initialFocusId = fromWallet
    ? resolveInitialTransferInput({
        lastInputCurrency: openingChoice.inputCurrency,
        isCurrencyVisible,
        fromCurrency: fromWallet.walletCurrency,
      })
    : undefined;

  useInitialTransferFocus({
    overlaysReady,
    initialId: initialFocusId,
    inputFormattedValues,
    inputValues,
    focusPhysically,
    setFocusedInputValues,
  });

  /** Whether the screen has focused an input yet, its own initial focus included. Until it
   *  has, the input it will focus is drawn highlighted. */
  const [hasFocusedInput, setHasFocusedInput] = useState(false);
  if (!hasFocusedInput && focusedInputValues) setHasFocusedInput(true);

  /** Created once and kept for the screen's lifetime, so the row animations never restart.
   *  The input the screen will focus starts highlighted. */
  const [inputAnimations] = useState(() =>
    Object.fromEntries(
      [ConvertInputType.FROM, ConvertInputType.TO, ConvertInputType.CURRENCY].map((type) => [
        type,
        new Animated.Value(type === initialFocusId ? 1 : 0),
      ]),
    ),
  );
  const highlightedId = focusedInputValues?.id ?? (hasFocusedInput ? undefined : initialFocusId);

  /** The display currency (USD is the fallback) and the wallets can resolve after the first
   *  render, which moves initialFocusId. Until the initial focus lands, the highlight jumps
   *  to it before paint instead of fading over from the input it guessed first. */
  useLayoutEffect(() => {
    if (hasFocusedInput) return;
    for (const type of [ConvertInputType.FROM, ConvertInputType.TO, ConvertInputType.CURRENCY]) {
      inputAnimations[type].setValue(type === initialFocusId ? 1 : 0);
    }
  }, [initialFocusId, inputAnimations, hasFocusedInput]);

  useEffect(() => {
    const focusedId = highlightedId;

    Animated.parallel(
      [ConvertInputType.FROM, ConvertInputType.TO, ConvertInputType.CURRENCY].map((type) =>
        Animated.timing(inputAnimations[type], {
          toValue: type === focusedId ? 1 : 0,
          ...ANIMATION_CONFIG,
        }),
      ),
    ).start();
  }, [highlightedId, inputAnimations]);

  const getAnimatedBackground = (type: ConvertInputType) => ({
    backgroundColor: inputAnimations[type].interpolate({
      inputRange: [0, 1],
      outputRange: [colors.surfaceInteractive, colors.surfacePressed],
    }),
  });

  /** Moving focus to another input releases the formatting lock held by the typed one. */
  if (
    focusedInputValues &&
    lockFormattingInputId &&
    lockFormattingInputId !== focusedInputValues.id
  ) {
    setLockFormattingInputId(null);
    setIsTyping(false);
  }

  useEffect(() => {
    if (fromWallet || !initialWallets) return;
    setWallets({
      fromWallet: initialWallets.initialFromWallet,
      toWallet: initialWallets.initialToWallet,
    });
  }, [fromWallet, initialWallets, setWallets]);

  /** Sets the amount to a percentage of the from-wallet balance with the locked-loading path,
   *  shared by the percentage chips and the migration prefill so both stay in step. */
  const applyBalancePercentage = useCallback(
    (percentage: number) => {
      if (!fromWallet) return;
      setLockFormattingInputId(null);
      setUiLocked(true);
      setLoadingPercent(percentage);
      setSelectedPercent(percentage);
      setInitialAmount(
        toWalletAmount({
          amount: Math.round((fromWallet.balance * percentage) / 100),
          currency: fromWallet.walletCurrency,
        }),
      );
    },
    [
      fromWallet,
      setLockFormattingInputId,
      setUiLocked,
      setLoadingPercent,
      setSelectedPercent,
      setInitialAmount,
    ],
  );

  /** Prefills the whole dollar balance once, so a migration user lands with 100% ready to
   *  confirm; reuses the chip path so it shows the spinner instead of flashing up from zero. */
  const hasPrefilledDrainAmountRef = useRef(false);
  useEffect(() => {
    if (!isDrainConversion || hasPrefilledDrainAmountRef.current || !fromWallet) {
      return;
    }
    hasPrefilledDrainAmountRef.current = true;
    applyBalancePercentage(FULL_BALANCE_PERCENTAGE);
  }, [isDrainConversion, fromWallet, applyBalancePercentage]);

  const handleSetMoneyAmount = useCallback(
    (amount: MoneyAmount<WalletOrDisplayCurrency>) => setMoneyAmount(amount),
    [setMoneyAmount],
  );

  const onSetFormattedValues = useCallback((values: InputValues | null) => {
    if (!values) return;
    setInputFormattedValues((prev): InputValues | null => {
      if (!prev) return values;
      const sameSnapshot =
        prev.formattedAmount === values.formattedAmount &&
        prev.fromInput.formattedAmount === values.fromInput.formattedAmount &&
        prev.toInput.formattedAmount === values.toInput.formattedAmount &&
        prev.currencyInput.formattedAmount === values.currencyInput.formattedAmount &&
        prev.fromInput.currency === values.fromInput.currency &&
        prev.toInput.currency === values.toInput.currency &&
        prev.currencyInput.currency === values.currencyInput.currency;
      return sameSnapshot ? prev : values;
    });
  }, []);

  useEffect(() => {
    if (displayCurrency === WalletCurrency.Usd && fromInputRef.current) {
      const value = renderValue(ConvertInputType.FROM) ?? '';
      const pos = findBtcSuffixIndex(value);
      setTimeout(() => {
        fromInputRef.current?.setNativeProps({ selection: { start: pos, end: pos } });
      }, 100);
    }
  }, [displayCurrency, renderValue]);

  if ((!isSelfCustodial && !data?.me?.defaultAccount) || !fromWallet) return null;

  /** Swaps the direction and saves it, so the next visit opens the same way round. */
  const flipWallets = () => {
    toggleWallet();
    saveSource(toWallet);
  };

  const toggleInputs = () => {
    if (uiLocked) return;

    haptics.select();
    setLockFormattingInputId(null);
    setIsTyping(false);
    setSelectedPercent(null);

    const currentFocusedId = focusedInputValues?.id ?? null;
    const newFocusedId =
      currentFocusedId === ConvertInputType.FROM ? ConvertInputType.TO : ConvertInputType.FROM;

    const hasValidAmountToRecalc = moneyAmount && moneyAmount.amount > 0;

    if (hasValidAmountToRecalc) {
      toggleInitiated.current = true;
      setIsToggleRecalculating(true);
      setUiLocked(true);
    }

    pendingFocusId.current = newFocusedId;

    const newFromCurrency = toWallet.walletCurrency;
    const newToCurrency = fromWallet.walletCurrency;

    const baseTarget =
      newFocusedId === ConvertInputType.FROM
        ? (inputValues.toInput as InputField)
        : (inputValues.fromInput as InputField);

    const newFocusedCurrency =
      newFocusedId === ConvertInputType.FROM ? newFromCurrency : newToCurrency;

    const targetAmount = hasValidAmountToRecalc
      ? moneyAmount
      : {
          ...baseTarget.amount,
          currency: newFocusedCurrency,
          currencyCode: newFocusedCurrency,
        };

    setFocusedInputValues({
      ...baseTarget,
      id: newFocusedId,
      isFocused: true,
      currency: newFocusedCurrency,
      amount: targetAmount,
    });

    setInputValues((prev) => ({
      ...prev,
      fromInput: {
        ...prev.toInput,
        id: ConvertInputType.FROM,
        isFocused: newFocusedId === ConvertInputType.FROM,
      },
      toInput: {
        ...prev.fromInput,
        id: ConvertInputType.TO,
        isFocused: newFocusedId === ConvertInputType.TO,
      },
      currencyInput: {
        ...prev.currencyInput,
        isFocused: currentFocusedId === ConvertInputType.CURRENCY,
      },
    }));

    setInputFormattedValues((prev: InputValues | null): InputValues | null => {
      if (!prev) return prev;

      return {
        ...prev,
        fromInput: {
          ...prev.toInput,
          id: ConvertInputType.FROM,
          isFocused: newFocusedId === ConvertInputType.FROM,
        },
        toInput: {
          ...prev.fromInput,
          id: ConvertInputType.TO,
          isFocused: newFocusedId === ConvertInputType.TO,
        },
        currencyInput: {
          ...prev.currencyInput,
          isFocused: currentFocusedId === ConvertInputType.CURRENCY,
        },
        formattedAmount: prev.formattedAmount,
      };
    });

    if (!hasValidAmountToRecalc) {
      flipWallets();
      focusPhysically(newFocusedId);
      pendingFocusId.current = null;
    }
  };

  const fromBalanceTexts = balanceTextsOf(balanceAmounts[fromWallet.kind], formatters);
  const toBalanceTexts = balanceTextsOf(balanceAmounts[toWallet.kind], formatters);
  const { onSourcePillPress, onDestinationPillPress, isFlipOffered } = transferSideSwitch({
    fromWallet,
    toWallet,
    sides: transferWallets,
    balances,
    destination,
    uiLocked,
    inputValues,
    setWallets,
    setFocusedInputValues,
    setLockFormattingInputId,
    setIsTyping,
    setSelectedPercent,
    setInitialAmount,
    setMoneyAmount,
    saveSource,
  });

  const exceedsBalance = lessThan({
    value: balanceAmounts[fromWallet.kind],
    lessThan: settlementSendAmount,
  });

  const belowMinimum =
    isSelfCustodial &&
    selfCustodialMinFromAmount !== null &&
    settlementSendAmount.amount > 0 &&
    settlementSendAmount.amount < selfCustodialMinFromAmount;

  const amountFieldError: string | undefined = (() => {
    if (exceedsBalance) {
      return LL.SendBitcoinScreen.amountExceed();
    }
    if (selfCustodialLimitsUnavailable) {
      return LL.StableBalance.conversionUnavailable();
    }
    if (belowMinimum && selfCustodialMinFromAmount !== null) {
      const minMoneyAmount = toWalletMoneyAmount(
        selfCustodialMinFromAmount,
        fromWallet.walletCurrency,
      );
      return LL.StableBalance.minimumConversion({
        amount: formatMoneyAmount({ moneyAmount: minMoneyAmount }),
      });
    }
    if (quoteBlocking) {
      return LL.ConversionDetailsScreen.dustError();
    }
  })();

  const hasError = Boolean(amountFieldError);

  /** A recalculation in flight (a wallet toggle, live typing, or a percentage chip applying
   *  its amount), during which the amount inputs must not be re-driven. */
  const isRecalculating = isToggleRecalculating || isTyping || Boolean(loadingPercent);
  const isPercentageSelectorLocked = uiLocked || isRecalculating;

  const isReviewDisabled =
    !isValidAmount ||
    uiLocked ||
    isRecalculating ||
    belowMinimum ||
    selfCustodialLimitsUnavailable ||
    quoteBlocking ||
    conversionGuard.isQuoting ||
    conversionGuard.hasQuoteError ||
    isSelfCustodialBooting;

  const isWalletToggleDisabled =
    !canToggleWallet || uiLocked || isDrainConversion || !isFlipOffered;
  const drainLockedPercentages = isDrainConversion
    ? PERCENTAGE_OPTIONS.filter((percentage) => percentage !== FULL_BALANCE_PERCENTAGE)
    : undefined;

  const setAmountToBalancePercentage = (percentage: number) => {
    if (uiLocked) return;
    applyBalancePercentage(percentage);
  };

  const moveToNextScreen = () => {
    navigation.navigate('conversionConfirmation', {
      fromBalance: fromWallet.kind,
      toBalance: toWallet.kind,
      moneyAmount,
      drainConversion,
    });
  };

  return (
    <Screen preset="fixed">
      <View style={styles.styleWalletContainer}>
        <View
          style={[styles.walletSelectorContainer, hasError && styles.walletSelectorContainerError]}
        >
          <Animated.View
            style={[styles.rowWrapTop, getAnimatedBackground(ConvertInputType.FROM)]}
            testID="wallet-row-from"
          >
            <WalletAmountRow
              inputRef={fromInputRef}
              value={renderValue(ConvertInputType.FROM)}
              placeholder={placeholderOf(fromWallet)}
              selection={caretSelectionFor(ConvertInputType.FROM)}
              isLocked={uiLocked}
              onOverlayPress={() => {
                if (!overlaysReady || uiLocked) return;
                saveChoice({ inputCurrency: fromWallet.walletCurrency });
                handleInputPress(ConvertInputType.FROM);
              }}
              onFocus={() => {
                const baseInput = inputFormattedValues?.fromInput ?? inputValues.fromInput;
                setFocusedInputValues({
                  ...baseInput,
                  currency: fromWallet.walletCurrency,
                  amount: {
                    ...baseInput.amount,
                    currency: fromWallet.walletCurrency,
                    currencyCode: fromWallet.walletCurrency,
                  },
                });
              }}
              currency={fromWallet.kind}
              onPillPress={onSourcePillPress}
              balancePrimary={fromBalanceTexts.primary}
              balanceSecondary={fromBalanceTexts.secondary}
              pillContainerStyle={pillContainerStyle}
              pillOnLayout={onPillLayout(fromWallet.kind)}
              pillWrapperStyle={styles.topRowPillAlign}
              inputContainerStyle={styles.topRowInputAlign}
            />
          </Animated.View>

          <View style={styles.walletSeparator} pointerEvents="box-none">
            <View
              style={[
                styles.line,
                (highlightedId === ConvertInputType.FROM ||
                  highlightedId === ConvertInputType.TO) &&
                  styles.lineHidden,
              ]}
              pointerEvents="none"
              testID="wallet-divider"
            />
            <WalletToggleButton
              loading={isRecalculating}
              disabled={isWalletToggleDisabled}
              isDirectionFixed={isDirectionFixed}
              onPress={toggleInputs}
              containerStyle={styles.switchButton}
              testID="wallet-toggle-button"
            />
          </View>

          <Animated.View
            style={[styles.rowWrapBottom, getAnimatedBackground(ConvertInputType.TO)]}
            testID="wallet-row-to"
          >
            <WalletAmountRow
              inputRef={toInputRef}
              value={renderValue(ConvertInputType.TO)}
              placeholder={placeholderOf(toWallet)}
              selection={caretSelectionFor(ConvertInputType.TO)}
              isLocked={uiLocked}
              onOverlayPress={() => {
                if (!overlaysReady || uiLocked) return;
                saveChoice({ inputCurrency: toWallet.walletCurrency });
                handleInputPress(ConvertInputType.TO);
              }}
              onFocus={() => {
                const baseInput = inputFormattedValues?.toInput ?? inputValues.toInput;
                setFocusedInputValues({
                  ...baseInput,
                  currency: toWallet.walletCurrency,
                  amount: {
                    ...baseInput.amount,
                    currency: toWallet.walletCurrency,
                    currencyCode: toWallet.walletCurrency,
                  },
                });
              }}
              currency={toWallet.kind}
              onPillPress={onDestinationPillPress}
              balancePrimary={toBalanceTexts.primary}
              balanceSecondary={toBalanceTexts.secondary}
              pillContainerStyle={pillContainerStyle}
              pillOnLayout={onPillLayout(toWallet.kind)}
            />
          </Animated.View>
        </View>

        <View
          style={[styles.currencyInputContainer, uiLocked && styles.disabledOpacity]}
          pointerEvents={uiLocked ? 'none' : 'auto'}
        >
          {displayCurrency !== WalletCurrency.Usd && (
            <CurrencyInput
              value={renderValue(ConvertInputType.CURRENCY)}
              inputRef={currencyInputRef}
              isFocused={focusedInputValues?.id === ConvertInputType.CURRENCY}
              onFocus={() => {
                /** Saved here, not on the From/To fields' focus: theirs also fires when the
                 *  screen focuses them itself, which is not the user's choice. This field
                 *  only gains focus from a tap. */
                saveChoice({ inputCurrency: 'display' });
                const baseInput = inputFormattedValues?.currencyInput ?? inputValues.currencyInput;
                setFocusedInputValues({
                  ...baseInput,
                  currency: DisplayCurrency,
                  amount: {
                    ...baseInput.amount,
                    currency: DisplayCurrency,
                    currencyCode: displayCurrency,
                  },
                });
              }}
              onChangeText={() => {}}
              currency={displayCurrency}
              placeholder={`${getCurrencySymbol({ currency: displayCurrency })}0`}
              AnimatedViewStyle={getAnimatedBackground(ConvertInputType.CURRENCY)}
            />
          )}
        </View>

        <View style={styles.errorRow}>
          <BlinkIcon
            accessible={false}
            name="warning"
            size={14}
            color={hasError ? colors.error : 'transparent'}
          />
          <Text
            type="p3"
            color={hasError ? colors.error : 'transparent'}
            testID="amount-field-error"
          >
            {amountFieldError || ' '}
          </Text>
        </View>
      </View>

      <View style={styles.bottomStack}>
        <PercentageSelector
          isLocked={isPercentageSelectorLocked}
          loadingPercent={loadingPercent}
          selectedPercent={selectedPercent}
          disabledOptions={drainLockedPercentages}
          onSelect={setAmountToBalancePercentage}
          testIdPrefix="convert"
          containerStyle={styles.percentageContainer}
        />

        <View
          style={[styles.keyboardContainer, uiLocked && styles.disabledOpacity]}
          pointerEvents={uiLocked ? 'none' : 'auto'}
        >
          <AmountInputScreen
            inputValues={inputValues}
            disabled={isDrainConversion}
            convertMoneyAmount={convertMoneyAmount}
            onAmountChange={handleSetMoneyAmount}
            onSetFormattedAmount={onSetFormattedValues}
            focusedInput={focusedInputValues}
            initialAmount={initialAmount}
            debounceMs={1000}
            lockFormattingUntilBlur={Boolean(lockFormattingInputId)}
            onTypingChange={(typing, focusedId) => {
              setIsTyping(typing);
              setTypingInputId(typing ? focusedId : null);
              if (typing && focusedId) setLockFormattingInputId(focusedId);
              /** A hand-typed amount no longer matches a preset, so drop the pressed chip. */
              if (typing) setSelectedPercent(null);
            }}
            onAfterRecalc={() => {
              setUiLocked(false);
              setLoadingPercent(null);
              if (toggleInitiated.current) {
                toggleInitiated.current = false;
                setIsToggleRecalculating(false);
                flipWallets();
                if (moneyAmount) handleSetMoneyAmount(moneyAmount);
                const id = pendingFocusId.current;
                if (id) {
                  focusPhysically(id);
                  pendingFocusId.current = null;
                }
              }
            }}
          />
        </View>

        <BlinkPrimaryButton
          title={LL.ConversionDetailsScreen.reviewTransfer()}
          containerStyle={styles.buttonContainer}
          disabled={isReviewDisabled}
          onPress={moveToNextScreen}
          testID="next-button"
        />
      </View>
    </Screen>
  );
};

const useStyles = makeStyles(({ colors }, currencyInput: boolean) => ({
  regionPendingContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardUnknownContainer: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 20,
    gap: 24,
  },
  cardUnknownText: {
    textAlign: 'center',
  },
  iconSlotContainer: {
    width: 30,
    height: 22,
    justifyContent: 'center',
    alignItems: 'center',
  },
  styleWalletContainer: {
    flexDirection: 'column',
    marginHorizontal: 20,
    marginTop: 16,
    /** The selector clips what overflows it, so the row that holds the amount has to grow
     *  with the amount: fixed, the figure loses its top half at the larger text sizes. */
    ...(currencyInput ? { minHeight: 70 * cappedFontScale() } : {}),
  },
  walletSelectorContainer: {
    flexDirection: 'column',
    backgroundColor: colors.surfaceInteractive,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: 'transparent',
    paddingHorizontal: 15,
    paddingTop: 0,
    paddingBottom: 0,
    overflow: 'hidden',
    position: 'relative',
  },
  walletSelectorContainerError: {
    borderColor: colors.error,
  },
  /** The top pill sits 9 lower than the bottom one (topRowPillAlign), so the top half takes
   *  9 less bottom padding than the bottom half's 6 + 10 and both halves come out the same
   *  height from their own content, at every font scale. */
  rowWrapTop: {
    marginHorizontal: -15,
    paddingHorizontal: 15,
    paddingBottom: 7,
  },
  topRowInputAlign: {
    alignSelf: 'flex-start',
    paddingTop: 18,
  },
  topRowPillAlign: {
    marginTop: 11,
  },
  rowWrapBottom: {
    marginHorizontal: -15,
    paddingHorizontal: 15,
    paddingTop: 6,
    paddingBottom: 10,
  },
  walletSeparator: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    position: 'relative',
    marginVertical: 0,
    zIndex: 2,
  },
  lineHidden: { opacity: 0 },
  line: { backgroundColor: colors.neutral, height: 1, flex: 1 },
  switchButton: {
    position: 'absolute',
    left: 100,
  },
  currencyInputContainer: {
    marginTop: 10,
  },
  bottomStack: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  percentageContainer: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 10,
    marginVertical: 0,
    gap: 12,
  },
  keyboardContainer: {
    marginHorizontal: 20,
    paddingTop: 0,
    paddingBottom: 15,
  },
  disabledOpacity: { opacity: 0.5 },
  buttonContainer: { marginHorizontal: 20, marginBottom: 20 },
  errorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 3,
    marginTop: 5,
  },
}));
