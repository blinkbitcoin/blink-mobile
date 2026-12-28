import {
  APP_STORE_LINK,
  APPROXIMATE_PREFIX,
  BLINK_DEEP_LINK_PREFIX,
  BLINK_DOMAIN,
  BLOCKED_COUNTRIES_FAQ_LINK,
  CONTACT_EMAIL_ADDRESS,
  getCloudBackupFilename,
  getCloudBackupFilenamePrefix,
  getInviteLink,
  LNURL_DOMAINS,
  MASK_CHAR,
  PLAY_STORE_LINK,
  PREFIX_LINKING,
  UNILATERAL_EXIT_CASE_STUDY_URL,
  WHATSAPP_CONTACT_NUMBER,
} from '@app/config/appinfo';

describe('getInviteLink', () => {
  it('appends the username as a path segment', () => {
    expect(getInviteLink('satoshi')).toBe('https://get.blink.sv/satoshi');
  });

  it('returns the bare invite link for a null username', () => {
    expect(getInviteLink(null)).toBe('https://get.blink.sv');
  });

  it('returns the bare invite link for an undefined username', () => {
    expect(getInviteLink(undefined)).toBe('https://get.blink.sv');
  });

  it('returns the bare invite link for an empty username', () => {
    expect(getInviteLink('')).toBe('https://get.blink.sv');
  });
});

describe('cloud backup filenames', () => {
  it('builds a prefix with the network lowercased', () => {
    expect(getCloudBackupFilenamePrefix('MAINNET')).toBe('blink-spark-backup-mainnet-');
  });

  it('builds the full filename from the prefix and the wallet identifier', () => {
    expect(getCloudBackupFilename('Regtest', 'abc123')).toBe(
      'blink-spark-backup-regtest-abc123.json',
    );
  });
});

describe('app constants', () => {
  it('exposes the support contact details', () => {
    expect(WHATSAPP_CONTACT_NUMBER).toBe('+50369835117');
    expect(CONTACT_EMAIL_ADDRESS).toBe('support@blink.sv');
  });

  it('exposes the store links', () => {
    expect(APP_STORE_LINK).toBe(
      'https://apps.apple.com/app/blink-bitcoin-beach-wallet/id1531383905',
    );
    expect(PLAY_STORE_LINK).toBe('https://play.google.com/store/apps/details?id=com.galoyapp');
  });

  it('lists the deep link prefixes the app handles', () => {
    expect(PREFIX_LINKING).toEqual([
      'https://pay.bbw.sv',
      'https://pay.blink.sv',
      'bitcoinbeach://',
      'blink://',
    ]);
  });

  it('lists the LNURL domains', () => {
    expect(LNURL_DOMAINS).toEqual(['blink.sv', 'pay.blink.sv', 'pay.bbw.sv']);
  });

  it('exposes the domain, the FAQ and case study links and the display constants', () => {
    expect(BLINK_DOMAIN).toBe('blink.sv');
    expect(BLOCKED_COUNTRIES_FAQ_LINK).toBe(
      'https://faq.blink.sv/creating-a-blink-account/which-countries-are-unable-to-download-and-activate-blink',
    );
    expect(UNILATERAL_EXIT_CASE_STUDY_URL).toBe(
      'https://www.blink.sv/blog/case-study-spark-unilateral-exit-on-bitcoin-mainnet',
    );
    expect(BLINK_DEEP_LINK_PREFIX).toBe('blink:/');
    expect(APPROXIMATE_PREFIX).toBe('~');
    expect(MASK_CHAR).toBe('•');
  });
});
