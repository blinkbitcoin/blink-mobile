import ApplePay from '@app/assets/icons/apple-pay.svg';
import Chain from '@app/assets/icons/chain.svg';
import GooglePay from '@app/assets/icons/google-pay.svg';
import Telegram from '@app/assets/icons/telegram.svg';
import Alert from '@app/assets/icons-redesign/alert.svg';
import Bitcoin from '@app/assets/icons-redesign/bitcoin.svg';
import BlinkLogoIcon from '@app/assets/icons-redesign/blink-icon.svg';
import BtcBook from '@app/assets/icons-redesign/btc-book.svg';
import BtcHand from '@app/assets/icons-redesign/btc-hand.svg';
import BtcOutline from '@app/assets/icons-redesign/btc-outline.svg';
import Btcpay from '@app/assets/icons-redesign/btcpay.svg';
import CaretUpCircle from '@app/assets/icons-redesign/caret-up-circle.svg';
import CheckBadge from '@app/assets/icons-redesign/check-badge.svg';
import CloseCrossWithBackground from '@app/assets/icons-redesign/close-cross-with-background.svg';
import CloudArrowUp from '@app/assets/icons-redesign/cloud-arrow-up.svg';
import Declined from '@app/assets/icons-redesign/declined.svg';
import DonationButton from '@app/assets/icons-redesign/donation-button.svg';
import EmergencyKit from '@app/assets/icons-redesign/emergency-kit.svg';
import HeartOutline from '@app/assets/icons-redesign/heart-outline.svg';
import LightningAddress from '@app/assets/icons-redesign/lightning-address.svg';
import Limits from '@app/assets/icons-redesign/limits.svg';
import MagicWand from '@app/assets/icons-redesign/magic-wand.svg';
import PaymentError from '@app/assets/icons-redesign/payment-error.svg';
import PaymentPending from '@app/assets/icons-redesign/payment-pending.svg';
import PaymentSuccess from '@app/assets/icons-redesign/payment-success.svg';
import PhysicalCard from '@app/assets/icons-redesign/physical-card.svg';
import PrivacyPolicy from '@app/assets/icons-redesign/privacy-policy.svg';
import QrCode from '@app/assets/icons-redesign/qr-code.svg';
import Receive from '@app/assets/icons-redesign/receive.svg';
import Send from '@app/assets/icons-redesign/send.svg';
import Spinner from '@app/assets/icons-redesign/spinner.svg';
import Sunglasses from '@app/assets/icons-redesign/sunglasses.svg';
import TelegramSimple from '@app/assets/icons-redesign/telegram-simple.svg';
import Upgrade from '@app/assets/icons-redesign/upgrade.svg';
import VisaPlatinum from '@app/assets/icons-redesign/visa-platinum.svg';
import WarningWithBackground from '@app/assets/icons-redesign/warning-with-background.svg';
import Welcome from '@app/assets/icons-redesign/welcome.svg';
import Woocommerce from '@app/assets/icons-redesign/woocommerce.svg';
import { makeStyles, useTheme } from '@rn-vui/themed';
import {
  ArrowDownIcon,
  ArrowLeftIcon,
  ArrowRightIcon,
  ArrowSquareOutIcon,
  ArrowsClockwiseIcon,
  ArrowsDownUpIcon,
  AsteriskIcon,
  BackspaceIcon,
  BankIcon,
  BellIcon,
  BookIcon,
  BookOpenIcon,
  CalculatorIcon,
  CalendarIcon,
  CaretDownIcon,
  CaretLeftIcon,
  CaretRightIcon,
  CaretUpIcon,
  CarIcon,
  ChartLineIcon,
  ChatCircleDotsIcon,
  CheckCircleIcon,
  CheckIcon,
  ClipboardIcon,
  ClockIcon,
  CloudIcon,
  CoinsIcon,
  CopyIcon,
  CreditCardIcon,
  CurrencyDollarIcon,
  DotsThreeVerticalIcon,
  DownloadSimpleIcon,
  EnvelopeIcon,
  EyeIcon,
  EyeSlashIcon,
  FileIcon,
  FingerprintSimpleIcon,
  FlagIcon,
  ForkKnifeIcon,
  FunnelIcon,
  GaugeIcon,
  GearSixIcon,
  GlobeIcon,
  HeadsetIcon,
  HouseIcon,
  ImageIcon,
  InfoIcon,
  KeyIcon,
  LightbulbIcon,
  LightningIcon,
  LinkIcon,
  ListIcon,
  LockIcon,
  MagnifyingGlassIcon,
  MapPinIcon,
  MapTrifoldIcon,
  MinusIcon,
  NoteIcon,
  PackageIcon,
  PaintBrushIcon,
  PencilSimpleLineIcon,
  PhoneIcon,
  PlusIcon,
  QuestionIcon,
  ScanIcon,
  ShareNetworkIcon,
  ShieldIcon,
  SnowflakeIcon,
  SpinnerGapIcon,
  SquaresFourIcon,
  StorefrontIcon,
  TranslateIcon,
  TrashIcon,
  TrophyIcon,
  UserIcon,
  UsersIcon,
  VideoIcon,
  WalletIcon,
  WarningCircleIcon,
  WarningIcon,
  XCircleIcon,
  XIcon,
} from 'phosphor-react-native';
import { type AccessibilityProps, type StyleProp, View, type ViewStyle } from 'react-native';

// ── Size presets ────────────────────────────────────────────────────────────

type IconSizeVariant = 'sm' | 'md' | 'lg' | 'xl';

export const ICON_SIZES = {
  sm: 16,
  md: 24,
  lg: 32,
  xl: 48,
} as const;

// ── Weight presets ──────────────────────────────────────────────────────────

export type IconWeight = 'thin' | 'regular' | 'bold';

// ── Icon maps ───────────────────────────────────────────────────────────────

const phosphorIconMap = {
  apps: SquaresFourIcon,
  'arrow-down': ArrowDownIcon,
  'arrow-left': ArrowLeftIcon,
  'arrow-right': ArrowRightIcon,
  'arrow-square-out': ArrowSquareOutIcon,
  'back-space': BackspaceIcon,
  bank: BankIcon,
  bell: BellIcon,
  book: BookIcon,
  clock: ClockIcon,
  brush: PaintBrushIcon,
  'book-open': BookOpenIcon,
  calculator: CalculatorIcon,
  calendar: CalendarIcon,
  car: CarIcon,
  card: CreditCardIcon,
  'caret-down': CaretDownIcon,
  'caret-left': CaretLeftIcon,
  asterisk: AsteriskIcon,
  'caret-right': CaretRightIcon,
  'caret-up': CaretUpIcon,
  chat: ChatCircleDotsIcon,
  check: CheckIcon,
  clipboard: ClipboardIcon,
  'check-circle': CheckCircleIcon,
  cloud: CloudIcon,
  coins: CoinsIcon,
  'document-outline': FileIcon,
  dollar: CurrencyDollarIcon,
  download: DownloadSimpleIcon,
  ellipsis: DotsThreeVerticalIcon,
  'email-add': EnvelopeIcon,
  error: XCircleIcon,
  eye: EyeIcon,
  'eye-slash': EyeSlashIcon,
  fingerprint: FingerprintSimpleIcon,
  filter: FunnelIcon,
  'fork-knife': ForkKnifeIcon,
  globe: GlobeIcon,
  graph: ChartLineIcon,
  headset: HeadsetIcon,
  'house-outline': HouseIcon,
  image: ImageIcon,
  info: InfoIcon,
  'key-outline': KeyIcon,
  lightbulb: LightbulbIcon,
  lightning: LightningIcon,
  link: LinkIcon,
  loading: SpinnerGapIcon,
  'lock-closed': LockIcon,
  'magnifying-glass': MagnifyingGlassIcon,
  map: MapTrifoldIcon,
  'map-pin': MapPinIcon,
  menu: ListIcon,
  minus: MinusIcon,
  note: NoteIcon,
  pencil: PencilSimpleLineIcon,
  people: UsersIcon,
  phone: PhoneIcon,
  plus: PlusIcon,
  question: QuestionIcon,
  rank: TrophyIcon,
  refresh: ArrowsClockwiseIcon,
  'report-flag': FlagIcon,
  scan: ScanIcon,
  settings: GearSixIcon,
  share: ShareNetworkIcon,
  shield: ShieldIcon,
  snowflake: SnowflakeIcon,
  speedometer: GaugeIcon,
  storefront: StorefrontIcon,
  support: HeadsetIcon,
  transfer: ArrowsDownUpIcon,
  translate: TranslateIcon,
  trash: TrashIcon,
  user: UserIcon,
  video: VideoIcon,
  wallet: WalletIcon,
  warning: WarningIcon,
  'warning-circle': WarningCircleIcon,
  close: XIcon,
  'copy-paste': CopyIcon,
  delivery: PackageIcon,
  approved: CheckCircleIcon,
} as const;

const customSvgMap = {
  'apple-pay': ApplePay,
  bitcoin: Bitcoin,
  'blink-icon': BlinkLogoIcon,
  'btc-book': BtcBook,
  'close-cross-with-background': CloseCrossWithBackground,
  declined: Declined,
  'google-pay': GooglePay,
  'lightning-address': LightningAddress,
  'payment-error': PaymentError,
  'emergency-kit': EmergencyKit,
  'payment-pending': PaymentPending,
  'payment-success': PaymentSuccess,
  'physical-card': PhysicalCard,
  'privacy-policy': PrivacyPolicy,
  telegram: Telegram,
  'telegram-simple': TelegramSimple,
  receive: Receive,
  send: Send,
  upgrade: Upgrade,
  'visa-platinum': VisaPlatinum,
  'warning-with-background': WarningWithBackground,
  alert: Alert,
  welcome: Welcome,
  'qr-code': QrCode,
  'btc-hand': BtcHand,
  'btc-outline': BtcOutline,
  'check-badge': CheckBadge,
  'cloud-arrow-up': CloudArrowUp,
  'heart-outline': HeartOutline,
  btcpay: Btcpay,
  'donation-button': DonationButton,
  woocommerce: Woocommerce,
  'caret-up-circle': CaretUpCircle,
  limits: Limits,
  chain: Chain,
  spinner: Spinner,
  'magic-wand': MagicWand,
  sunglasses: Sunglasses,
} as const;

export const icons = { ...phosphorIconMap, ...customSvgMap } as const;

export type IconNamesType = keyof typeof icons;
export const IconNames = Object.keys(icons);

// ── Props ───────────────────────────────────────────────────────────────────

/** Mutually exclusive size specification: numeric `size`, a preset `sizeVariant`, or explicit `width`/`height`. */
type IconSizeProps =
  | { size: number; sizeVariant?: never; width?: never; height?: never }
  | { size?: never; sizeVariant: IconSizeVariant; width?: never; height?: never }
  | { size?: never; sizeVariant?: never; width: number; height: number };

type BlinkIconProps = {
  name: IconNamesType;
  color?: string;
  style?: StyleProp<ViewStyle>;
  backgroundColor?: string;
  opacity?: number;
  containerSize?: number;
  weight?: IconWeight;
} & IconSizeProps &
  IconAccessibilityProps;

/**
 * An icon that means something on its own (a status, a logo) takes an
 * `accessibilityLabel`; one beside text that already says it is decorative:
 * `accessible={false}`. The a11y/accessible-name lint rule asks for one or the other.
 */
type IconAccessibilityProps = Pick<
  AccessibilityProps,
  'accessible' | 'accessibilityLabel' | 'importantForAccessibility'
>;

/** A labelled icon is an image a screen reader stops on; any other is left as it was. */
const iconAccessibility = ({
  accessible,
  accessibilityLabel,
  importantForAccessibility,
}: IconAccessibilityProps): AccessibilityProps =>
  accessibilityLabel
    ? {
        accessible: accessible ?? true,
        accessibilityLabel,
        accessibilityRole: 'image',
        importantForAccessibility,
      }
    : { accessible, importantForAccessibility };

// ── Helpers ─────────────────────────────────────────────────────────────────

export const circleDiameterThatContainsSquare = (squareSize: number) => {
  // biome-ignore lint/suspicious/noApproximativeNumericConstant: Math.SQRT2 rounds some sizes differently (64 gives 91, not 90), changing rendered icon containers
  const SQRT2 = 1.414;
  return Math.round(squareSize * SQRT2);
};

// ── Component ───────────────────────────────────────────────────────────────

/**
 * Unified icon component supporting two rendering strategies:
 *
 * - **Phosphor icons** — vector icons from `phosphor-react-native`, looked up via
 *   `phosphorIconMap`. Supports `size`, `color`, and `weight` props natively.
 *
 * - **Custom SVGs** — project-specific SVG assets (e.g. payment status, brand logos),
 *   looked up via `customSvgMap`. Rendered via `react-native-svg`.
 *
 * Icon resolution falls back to the custom SVG map when the name is not found in the
 * Phosphor map. Use `IconNamesType` (derived from both maps) for type-safe name values.
 */
export const BlinkIcon = ({
  name,
  size,
  sizeVariant,
  width = 0,
  height = 0,
  color,
  style,
  backgroundColor,
  opacity,
  containerSize,
  weight = 'regular',
  accessible,
  accessibilityLabel,
  importantForAccessibility,
}: BlinkIconProps) => {
  const {
    theme: { colors },
  } = useTheme();

  const resolvedSize =
    size ?? (sizeVariant ? ICON_SIZES[sizeVariant] : undefined) ?? Math.max(width, height);
  const resolvedColor = color || colors.textOnBackground;

  const a11y = iconAccessibility({ accessible, accessibilityLabel, importantForAccessibility });

  const styles = useStyles({
    backgroundColor,
    opacity,
    size: resolvedSize,
    containerSize,
  });

  /*
   * The background container sets collapsable={false} so it always has a native
   * view. A transparent container (an iconOnly button at rest) is otherwise
   * flattened away, and when pressing gives it a background the new-architecture
   * Android view is created without its border radius: a square, not a circle.
   */
  if (name in phosphorIconMap) {
    const PhosphorIcon = phosphorIconMap[name as keyof typeof phosphorIconMap];
    if (backgroundColor) {
      return (
        <View collapsable={false} style={[style, styles.iconContainerStyle]} {...a11y}>
          <PhosphorIcon
            size={resolvedSize}
            color={resolvedColor}
            weight={weight}
            testID={`icon-${name}`}
          />
        </View>
      );
    }
    return (
      <PhosphorIcon
        size={resolvedSize}
        color={resolvedColor}
        weight={weight}
        style={[style, { opacity: opacity || 1 }]}
        testID={`icon-${name}`}
        {...a11y}
      />
    );
  }

  /**
   * `name` is typed as a valid icon key, but callers can cast an arbitrary
   * runtime string (e.g. a backend-provided icon name) through `as IconNamesType`,
   * so an unmapped name can reach here. Render nothing rather than `undefined`,
   * which would otherwise crash the whole subtree with "Element type is invalid".
   */
  if (!(name in customSvgMap)) {
    return null;
  }

  const SvgIcon = customSvgMap[name as keyof typeof customSvgMap];
  if (backgroundColor) {
    return (
      <View collapsable={false} style={[style, styles.iconContainerStyle]} {...a11y}>
        <SvgIcon
          width={resolvedSize}
          height={resolvedSize}
          color={resolvedColor}
          testID={`icon-${name}`}
        />
      </View>
    );
  }
  return (
    <SvgIcon
      opacity={opacity || 1}
      /* Falls back to resolvedSize, not to the raw width/height: those default
         to 0, so a caller passing only sizeVariant would otherwise render the
         icon at zero pixels. Kept per-axis rather than using resolvedSize
         outright so an explicit width/height pair stays non-square. */
      width={width || resolvedSize}
      height={height || resolvedSize}
      color={resolvedColor}
      style={style}
      testID={`icon-${name}`}
      {...a11y}
    />
  );
};

// ── Styles ──────────────────────────────────────────────────────────────────

type UseStylesProps = {
  backgroundColor?: string;
  opacity?: number;
  size: number;
  containerSize?: number;
};

const useStyles = makeStyles(
  (_, { backgroundColor, opacity, size, containerSize }: UseStylesProps) => {
    const resolvedContainerSize = containerSize ?? circleDiameterThatContainsSquare(size);
    return {
      iconContainerStyle: {
        opacity: opacity || 1,
        backgroundColor,
        borderRadius: resolvedContainerSize / 2,
        width: resolvedContainerSize,
        height: resolvedContainerSize,
        alignItems: 'center',
        justifyContent: 'center',
      },
    };
  },
);
