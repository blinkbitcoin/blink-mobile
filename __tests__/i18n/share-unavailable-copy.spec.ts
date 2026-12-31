import { i18nObject } from '@app/i18n/i18n-util';
import { loadLocale } from '@app/i18n/i18n-util.sync';

// The toast a tap on the greyed-out Share shows on transaction details
describe('TransactionDetailScreen share-unavailable copy', () => {
  it('reads the approved English', async () => {
    loadLocale('en');
    const LL = i18nObject('en');

    expect(LL.TransactionDetailScreen.stillPending()).toBe('Transaction is still pending');
    expect(LL.TransactionDetailScreen.failedToSettle()).toBe(
      'This transaction has failed to settle',
    );
  });

  // "afgehandel" reads as a literal "settled"; the payment could not be completed
  it("says 'could not be completed' in Afrikaans", async () => {
    loadLocale('af');

    expect(i18nObject('af').TransactionDetailScreen.failedToSettle()).toBe(
      'Hierdie transaksie kon nie voltooi word nie',
    );
  });
});
