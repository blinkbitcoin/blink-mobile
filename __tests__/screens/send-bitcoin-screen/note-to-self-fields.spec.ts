import { sendNoteFieldsOf } from '@app/screens/send-bitcoin-screen/note-to-self-fields';
import { PaymentType } from '@blinkbitcoin/blink-client';
import { it } from '@jest/globals';

describe('sendNoteFieldsOf', () => {
  it('asks a self-custodial on-chain send for a note to self only', async () => {
    expect(
      sendNoteFieldsOf({
        paymentType: PaymentType.Onchain,
        canSetMemo: true,
        isSelfCustodial: true,
      }),
    ).toEqual({
      showsMemo: false,
      memoIsNoteToSelf: true,
      isInvoiceMemo: false,
      asksNoteToSelf: true,
    });
  });

  it('keeps a custodial on-chain memo, read as a note to self, until the backend saves one', async () => {
    expect(
      sendNoteFieldsOf({
        paymentType: PaymentType.Onchain,
        canSetMemo: true,
        isSelfCustodial: false,
      }),
    ).toEqual({
      showsMemo: true,
      memoIsNoteToSelf: true,
      isInvoiceMemo: false,
      asksNoteToSelf: false,
    });
  });

  it("shows an invoice's memo read-only, then asks for a note to self", async () => {
    expect(
      sendNoteFieldsOf({
        paymentType: PaymentType.Lightning,
        canSetMemo: false,
        memo: 'Pay to Próspera',
        isSelfCustodial: true,
      }),
    ).toEqual({
      showsMemo: true,
      memoIsNoteToSelf: false,
      isInvoiceMemo: true,
      asksNoteToSelf: true,
    });
  });

  it('keeps the note to the recipient on an invoice without a memo', async () => {
    expect(
      sendNoteFieldsOf({
        paymentType: PaymentType.Lightning,
        canSetMemo: true,
        isSelfCustodial: true,
      }),
    ).toEqual({
      showsMemo: true,
      memoIsNoteToSelf: false,
      isInvoiceMemo: false,
      asksNoteToSelf: false,
    });
  });

  it.each([PaymentType.Intraledger, PaymentType.Lnurl])(
    'leaves a %s send as it was',
    async (paymentType) => {
      expect(sendNoteFieldsOf({ paymentType, canSetMemo: true, isSelfCustodial: true })).toEqual({
        showsMemo: true,
        memoIsNoteToSelf: false,
        isInvoiceMemo: false,
        asksNoteToSelf: false,
      });
    },
  );
});
