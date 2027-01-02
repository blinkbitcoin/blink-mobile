import { WalletCurrency } from '@app/graphql/generated';
import type { PaymentDetail } from '@app/screens/send-bitcoin-screen/payment-details/index.types';
import { ReviewHighFeeSheet } from '@app/screens/send-bitcoin-screen/review/review-high-fee-sheet';
import type useFee from '@app/screens/send-bitcoin-screen/use-fee';
import { act, render } from '@testing-library/react-native';
import type React from 'react';

type SheetProps = { isVisible: boolean; onAccept: () => void; onClose: () => void };

let mockSheet: SheetProps;
jest.mock('@app/screens/send-bitcoin-screen/high-fee-sheet', () => ({
  HighFeeSheet: (props: SheetProps) => {
    mockSheet = props;
    return null;
  },
}));

type Fee = ReturnType<typeof useFee>;

const sats = (amount: number) => ({
  amount,
  currency: WalletCurrency.Btc,
  currencyCode: 'BTC',
});

/** Everything is in sats already, so the conversion hands each amount back. */
const paymentDetail = (paymentType: string) =>
  ({
    paymentType,
    settlementAmount: sats(1000),
    convertMoneyAmount: (amount: unknown) => amount,
  }) as unknown as PaymentDetail<WalletCurrency>;

const quote = (amount: number) => ({ status: 'set', amount: sats(amount) }) as unknown as Fee;

const ui = (props: Partial<React.ComponentProps<typeof ReviewHighFeeSheet>> = {}) => (
  <ReviewHighFeeSheet
    paymentDetail={paymentDetail('lightning')}
    fee={quote(600)}
    isBlocked={false}
    {...props}
  />
);

describe('ReviewHighFeeSheet', () => {
  it('opens once a Lightning quote lands above a quarter of the amount', async () => {
    await render(ui());

    expect(mockSheet.isVisible).toBe(true);
  });

  it('stays closed for a fee of a quarter of the amount or less', async () => {
    await render(ui({ fee: quote(250) }));

    expect(mockSheet.isVisible).toBe(false);
  });

  it('leaves on-chain to amount entry, where its tier was quoted', async () => {
    await render(ui({ paymentDetail: paymentDetail('onchain') }));

    expect(mockSheet.isVisible).toBe(false);
  });

  it('stays closed while the quote is still out', async () => {
    await render(ui({ fee: { status: 'loading' } as unknown as Fee }));

    expect(mockSheet.isVisible).toBe(false);
  });

  it('waits while something blocks the send', async () => {
    await render(ui({ isBlocked: true }));

    expect(mockSheet.isVisible).toBe(false);
  });

  it('stays dismissed for the same quote, and warns again for a new one', async () => {
    const fee = quote(600);
    const view = await render(ui({ fee }));

    await act(() => mockSheet.onAccept());
    expect(mockSheet.isVisible).toBe(false);

    await view.rerender(ui({ fee }));
    expect(mockSheet.isVisible).toBe(false);

    await view.rerender(ui({ fee: quote(700) }));
    expect(mockSheet.isVisible).toBe(true);

    await act(() => mockSheet.onClose());
    expect(mockSheet.isVisible).toBe(false);
  });
});
