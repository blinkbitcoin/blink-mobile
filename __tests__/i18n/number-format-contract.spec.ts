import fs from 'node:fs';
import path from 'node:path';
// Installs the Intl polyfills exactly as the app does at start-up: on a device every
// number goes through @formatjs/intl-numberformat (forced over Hermes's own Intl), so
// this is what the wallet shows.
import { LocaleToTranslateLanguageSelector } from '@app/i18n/mapping';

/**
 * The number-formatting contract: every way the app formats a number, run through the
 * polyfill the app ships, in every locale it ships, pinned in a snapshot. An upgrade of
 * the polyfill or its CLDR data shows up here as a diff of exactly what users would see.
 *
 * The call-site guard below keeps the contract complete: a new Intl.NumberFormat or
 * toLocaleString call in app/ fails until it is listed (and, for numbers, covered here).
 */

const LOCALES = Object.keys(LocaleToTranslateLanguageSelector);

/** Amounts as the wallet meets them: zero, small, fractional, rounding edges, sats-scale
 *  integers, the 21M supply, a negative, and a tiny fraction. */
const NUMBERS = [
  0, 0.5, 1, 7, 12.5, 999.995, 1000, 1234.5678, 100_000_000, 21_000_000, -1234.5, 0.00001234,
];

const formatAll = (format: (value: number) => string, values = NUMBERS) =>
  Object.fromEntries(values.map((value) => [String(value), format(value)]));

const perLocale = (format: (locale: string) => Record<string, string>) =>
  Object.fromEntries(LOCALES.map((locale) => [locale, format(locale)]));

describe('number formatting contract', () => {
  it('formats through the formatjs polyfill the app ships, not the runtime Intl', () => {
    expect((Intl.NumberFormat as unknown as { polyfilled?: boolean }).polyfilled).toBe(true);
    // toLocaleString is replaced too, so the call sites that use it are covered by the same data.
    expect((1234.5).toLocaleString('de')).toBe(new Intl.NumberFormat('de').format(1234.5));
  });

  // Call sites that pin 'en-US'.
  describe('en-US, as the call sites that pin it format', () => {
    it('display-currency amounts with a fixed number of fraction digits (use-display-currency)', () => {
      const byDigits = Object.fromEntries(
        [0, 1, 2, 3].map((digits) => [
          `${digits} digits`,
          formatAll((value) =>
            Intl.NumberFormat('en-US', {
              minimumFractionDigits: digits,
              maximumFractionDigits: digits,
            }).format(Math.abs(value)),
          ),
        ]),
      );
      expect(byDigits).toMatchSnapshot();
    });

    it('plain grouping (card amounts, deposit tiers, fee thresholds)', () => {
      expect(formatAll((value) => Intl.NumberFormat('en-US').format(value))).toMatchSnapshot();
      expect(formatAll((value) => value.toLocaleString('en-US'))).toEqual(
        formatAll((value) => Intl.NumberFormat('en-US').format(value)),
      );
    });

    it('compact notation (deposit fees)', () => {
      expect(
        formatAll((value) => new Intl.NumberFormat('en-US', { notation: 'compact' }).format(value)),
      ).toMatchSnapshot();
    });

    it('up to two fraction digits (fee rates)', () => {
      expect(
        formatAll((value) => value.toLocaleString('en-US', { maximumFractionDigits: 2 })),
      ).toMatchSnapshot();
    });

    it('narrow hour and minute units (invoice expiry in contextual info)', () => {
      const unit = (u: 'hour' | 'minute') =>
        formatAll(
          (value) =>
            new Intl.NumberFormat('en-US', {
              style: 'unit',
              unit: u,
              unitDisplay: 'narrow',
            }).format(value),
          [0, 1, 2, 59, 90],
        );
      expect({ hour: unit('hour'), minute: unit('minute') }).toMatchSnapshot();
    });
  });

  // Call sites that format in the user's locale (or the device's, which is one of these).
  describe('every supported locale', () => {
    it('plain numbers (map distances, the amount pad, unclaimed deposits)', () => {
      expect(
        perLocale((locale) => formatAll((value) => value.toLocaleString(locale))),
      ).toMatchSnapshot();
    });

    it('up to two fraction digits (the level 1 daily limit)', () => {
      expect(
        perLocale((locale) =>
          formatAll((value) => value.toLocaleString(locale, { maximumFractionDigits: 2 })),
        ),
      ).toMatchSnapshot();
    });

    it('narrow duration units (fee tier ETAs, backup reminders: formatDuration)', () => {
      expect(
        perLocale((locale) =>
          Object.fromEntries(
            (['second', 'minute', 'hour', 'day'] as const).flatMap((unit) =>
              [0, 1, 1.5, 2, 24].map((value) => [
                `${value} ${unit}`,
                new Intl.NumberFormat(locale, {
                  style: 'unit',
                  unit,
                  unitDisplay: 'narrow',
                }).format(value),
              ]),
            ),
          ),
        ),
      ).toMatchSnapshot();
    });
  });
});

/**
 * Every call in app/ that can format a number, by file. Number formatting is covered by
 * the contract above; the date ones format with Intl.DateTimeFormat, which the app does
 * not polyfill, and are listed so a new call of either kind is a deliberate decision.
 */
const KNOWN_CALL_SITES: Record<string, { number: number; date: number }> = {
  'app/components/amount-input-screen/number-pad-reducer.ts': { number: 1, date: 0 },
  'app/components/contextual-info/contextual-info.tsx': { number: 2, date: 0 },
  'app/components/map-component/place-search-modal.tsx': { number: 1, date: 0 },
  'app/components/price-history/price-history.tsx': { number: 0, date: 1 },
  'app/components/transaction-date/transaction-date.tsx': { number: 0, date: 1 },
  'app/graphql/transactions.ts': { number: 0, date: 1 },
  'app/hooks/use-display-currency.ts': { number: 1, date: 0 },
  'app/hooks/use-level1-daily-limit.ts': { number: 1, date: 0 },
  'app/screens/card-screen/onboarding/investment-flow/investment-terms.ts': { number: 2, date: 0 },
  'app/screens/card-screen/utils/amount.ts': { number: 1, date: 0 },
  'app/screens/self-custodial/onboarding/hooks/use-cloud-backup.ts': { number: 0, date: 1 },
  'app/screens/self-custodial/onboarding/restore/emergency/views/recovery-summary-view.tsx': {
    number: 1,
    date: 0,
  },
  'app/screens/self-custodial/recovery-backup/recovery-backup-screen.tsx': { number: 0, date: 1 },
  'app/screens/settings-screen/fee-rates-screen.tsx': { number: 3, date: 0 },
  'app/screens/unclaimed-deposits/unclaimed-deposits-screen.tsx': { number: 1, date: 0 },
  'app/utils/date.ts': { number: 1, date: 1 },
  'app/utils/deposit-fees.ts': { number: 2, date: 0 },
};

const CALL = /Intl\.NumberFormat\(|\.toLocaleString\(/g;

const sourceFiles = (dir: string): string[] =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(full);
    return /\.(ts|tsx)$/.test(entry.name) && !/\.spec\.tsx?$/.test(entry.name) ? [full] : [];
  });

describe('number formatting call sites', () => {
  it('lists every formatting call in app/, so a new one is covered before it ships', () => {
    const root = path.resolve(__dirname, '..', '..');
    const found = Object.fromEntries(
      sourceFiles(path.join(root, 'app'))
        .map(
          (file) =>
            [
              path.relative(root, file),
              (fs.readFileSync(file, 'utf8').match(CALL) ?? []).length,
            ] as const,
        )
        .filter(([, count]) => count > 0),
    );
    const known = Object.fromEntries(
      Object.entries(KNOWN_CALL_SITES).map(([file, { number, date }]) => [file, number + date]),
    );

    expect(found).toEqual(known);
  });
});
