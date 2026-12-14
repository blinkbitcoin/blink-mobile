// What a custodial account holds and who it knows, made by the account fixture on the local
// backend: a funded wallet (a received transaction), contacts (users it has paid) and other
// users. A request of the account fixture is folded into the account the variant starts in;
// every name a story gives is a fresh user each run (fixtures/people.mts).
import { backend, Given, runFixture } from '../../../tools/story-contract/src/dsl/index.mts';

/** Whole sats as a story writes them, `10000` or `10,000`, as text; null for anything else. */
const satsOf = (written: string): string | null =>
  /^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(written) ? written.replaceAll(',', '') : null;

/** Sats a wallet that "has transactions" receives: one payment in, a balance to spend. */
const WITH_TRANSACTIONS = '1000';

export default [
  Given('my Bitcoin Balance holds {word} sats', (amount, { namespace, require }) => {
    const sats = satsOf(amount);
    if (sats === null) return null;
    if (namespace === 'non-custodial') {
      require(backend('non-custodial-funding'));
      return [runFixture('account', { kind: 'non-custodial' })];
    }
    return [runFixture('account', { bitcoinSats: sats })];
  }),
  Given('I am logged in to a custodial account with transactions', () => [
    runFixture('account', { kind: 'custodial', bitcoinSats: WITH_TRANSACTIONS }),
  ]),
  Given('I have contacts {string} and {string}', (first, second, { namespace, require }) => {
    if (namespace === 'non-custodial') {
      require(backend('contacts'));
      return [runFixture('account', { kind: 'non-custodial' })];
    }
    return [runFixture('account', { contacts: `${first},${second}` })];
  }),
  Given('{string} exists and is not in my contacts', (username) => [
    runFixture('user', { username }),
  ]),
];
