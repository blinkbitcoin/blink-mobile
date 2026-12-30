import type { WalletCurrency } from '@app/graphql/generated';
import { i18nObject } from '@app/i18n/i18n-util';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import type { PaymentDetail } from '@app/screens/send-bitcoin-screen/payment-details/index.types';
import { useReviewDestination } from '@app/screens/send-bitcoin-screen/review/use-review-destination';
import { it } from '@jest/globals';
import { renderHook } from '@testing-library/react-native';

loadLocale('en');
const LL = i18nObject('en');

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({ LL }),
}));

jest.mock('@app/hooks', () => ({
  useAppConfig: () => ({
    appConfig: { blinkInstance: { lnAddressHostname: 'blink.sv' } },
  }),
}));

type PaymentType = PaymentDetail<WalletCurrency>['paymentType'];

const ADDRESS = 'bc1q6pwejxkd0gfr2m7fvs4yh3nh5ul7zc8smg9fq4aw';

const reviewDestination = async (paymentType: PaymentType, destination: string) =>
  (await renderHook(() => useReviewDestination({ destination, paymentType }))).result.current;

describe('useReviewDestination', () => {
  /** Review's hero reads the destination as amount entry's does. */
  it.each([
    ['intraledger', 'andrejstack', 'andrejstack@blink.sv'],
    ['lnurl', 'alice@walletofsatoshi.com', 'alice@walletofsatoshi.com'],
    ['onchain', ADDRESS, 'bc1q6pwejx...mg9fq4aw'],
  ] as const)('captions a %s destination as %s → %s', async (type, destination, caption) => {
    expect((await reviewDestination(type, destination)).caption).toBe(caption);
  });

  /** The type the removed Destination field carried in its title, now a details row. */
  it.each([
    ['intraledger', 'Intraledger'],
    ['onchain', 'Onchain'],
    ['lightning', 'Lightning'],
    ['lnurl', 'Lightning'],
    // Self-custodial Spark sends reach review with a "spark" type the shared union omits.
    ['spark' as PaymentType, 'Spark'],
  ] as const)("labels a %s payment's type %s", async (type, label) => {
    expect((await reviewDestination(type, 'andrejstack')).typeLabel).toBe(label);
  });

  /** The caption is shortened, the copy is not: an address pastes whole, and a username
   *  goes with its host so it pastes as an address. */
  it.each([
    ['intraledger', 'andrejstack', 'andrejstack@blink.sv'],
    ['onchain', ADDRESS, ADDRESS],
    ['lnurl', 'alice@walletofsatoshi.com', 'alice@walletofsatoshi.com'],
  ] as const)('copies a %s destination as %s → %s', async (type, destination, copyText) => {
    expect((await reviewDestination(type, destination)).copyText).toBe(copyText);
  });
});
