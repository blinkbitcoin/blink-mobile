import { useDisplayCurrency } from '@app/hooks/use-display-currency';
import { usePayments } from '@app/hooks/use-payments';
import { usePriceConversion } from '@app/hooks/use-price-conversion';
import type { ConvertAmountAdjustment, ConvertParams, ConvertQuote } from '@app/types/payment';
import { formatUsdInDisplay } from '@app/utils/amounts';
import { useEffect, useMemo, useState } from 'react';

const QuoteStatus = {
  Idle: 'idle',
  Loading: 'loading',
  Ready: 'ready',
  Error: 'error',
} as const;

type QuoteStatus = (typeof QuoteStatus)[keyof typeof QuoteStatus];

export type ConversionQuoteState = {
  isQuoting: boolean;
  hasQuoteError: boolean;
  quote: ConvertQuote | null;
  feeText: string;
  amountAdjustment: ConvertAmountAdjustment | null;
};

export const useConversionQuote = (quoteParams: ConvertParams | null): ConversionQuoteState => {
  const { getConversionQuote } = usePayments();
  const { formatMoneyAmount } = useDisplayCurrency();
  const { convertMoneyAmount } = usePriceConversion();

  const [state, setState] = useState<{
    status: QuoteStatus;
    quote: ConvertQuote | null;
  }>({ status: QuoteStatus.Idle, quote: null });

  /** With nothing to quote the state drops back to idle, adjusted during render rather than
   *  from the effect so no render pairs absent params with a stale quote. */
  const canQuote = Boolean(getConversionQuote && quoteParams);
  if (!canQuote && state.status !== QuoteStatus.Idle) {
    setState({ status: QuoteStatus.Idle, quote: null });
  }

  useEffect(() => {
    if (!getConversionQuote || !quoteParams) return;
    let cancelled = false;
    // oxlint-disable-next-line react/set-state-in-effect -- marks the SDK fetch this effect starts; moving it into render would drop the one commit that still carries the previous quote, which use-conversion's snapshot pinning relies on, and change when re-quotes fire
    setState({ status: QuoteStatus.Loading, quote: null });
    getConversionQuote(quoteParams)
      .then((quote) => {
        if (cancelled) return;
        if (!quote) {
          return setState({ status: QuoteStatus.Error, quote: null });
        }
        setState({ status: QuoteStatus.Ready, quote });
      })
      .catch(() => {
        if (cancelled) return;
        // Bridge already records to crashlytics with breadcrumbs
        // (`createGetConversionQuote` in `app/self-custodial/bridge/convert.ts`),
        // so the hook only needs to surface the Error state to the UI.
        setState({ status: QuoteStatus.Error, quote: null });
      });
    return () => {
      cancelled = true;
    };
  }, [getConversionQuote, quoteParams]);

  const { quote } = state;

  const feeText = useMemo(() => {
    if (!quote) return '';
    return formatUsdInDisplay(quote.feeAmount.amount, {
      formatMoneyAmount,
      convertMoneyAmount,
    });
  }, [quote, formatMoneyAmount, convertMoneyAmount]);

  const amountAdjustment = useMemo<ConvertAmountAdjustment | null>(() => {
    if (!quote) return null;
    return quote.amountAdjustment ?? null;
  }, [quote]);

  return {
    isQuoting: state.status === QuoteStatus.Loading,
    hasQuoteError: state.status === QuoteStatus.Error,
    quote: state.quote,
    feeText,
    amountAdjustment,
  };
};
