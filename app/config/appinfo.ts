export const WHATSAPP_CONTACT_NUMBER = '+50369835117';
export const CONTACT_EMAIL_ADDRESS = 'support@blink.sv';
export const APP_STORE_LINK = 'https://apps.apple.com/app/blink-bitcoin-beach-wallet/id1531383905';
export const PLAY_STORE_LINK = 'https://play.google.com/store/apps/details?id=com.galoyapp';
export const PREFIX_LINKING = [
  'https://pay.bbw.sv',
  'https://pay.blink.sv',
  'bitcoinbeach://',
  'blink://',
];

// FIXME this should come from globals.lightningAddressDomainAliases
export const LNURL_DOMAINS = ['blink.sv', 'pay.blink.sv', 'pay.bbw.sv'];

export const getInviteLink = (_username: string | null | undefined) => {
  const username = _username ? `/${_username}` : '';
  return `https://get.blink.sv${username}`;
};

export const BLINK_DOMAIN = 'blink.sv';

export const BLOCKED_COUNTRIES_FAQ_LINK =
  'https://faq.blink.sv/creating-a-blink-account/which-countries-are-unable-to-download-and-activate-blink';

export const UNILATERAL_EXIT_CASE_STUDY_URL =
  'https://www.blink.sv/blog/case-study-spark-unilateral-exit-on-bitcoin-mainnet';

export const getCloudBackupFilenamePrefix = (network: string) =>
  `blink-spark-backup-${network.toLowerCase()}-`;

export const getCloudBackupFilename = (network: string, walletIdentifier: string) =>
  `${getCloudBackupFilenamePrefix(network)}${walletIdentifier}.json`;

export const BLINK_DEEP_LINK_PREFIX = 'blink:/';
export const TELEGRAM_CALLBACK_PATH = 'auth/passport-callback';
export const APPROXIMATE_PREFIX = '~';
export const MASK_CHAR = '•';
