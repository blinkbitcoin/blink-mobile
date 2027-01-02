import type { Network } from '@app/graphql/generated';
import { buildBitcoinUri } from '@app/utils/bitcoin-uri';
import { decodeInvoiceString, type Network as NetworkLibBlink } from '@blinkbitcoin/blink-client';

import { type GetFullUriInput, Invoice } from './index.types';

export const getPaymentRequestFullUri = ({
  input,
  amount,
  memo,
  uppercase = false,
  prefix = true,
  type = Invoice.OnChain,
}: GetFullUriInput): string => {
  if (type === Invoice.Lightning || type === Invoice.PayCode) {
    return uppercase ? input.toUpperCase() : input;
  }

  return buildBitcoinUri({
    address: input,
    amountSats: amount,
    memo,
    uppercase,
    prefix,
  });
};

export const getDefaultMemo = (bankName: string) => {
  return `Pay to ${bankName} Wallet user`;
};

export const secondsToH = (seconds: number): string => {
  const h = Math.floor(seconds / 3600);

  const hDisplay = h > 0 ? `${h}h` : '';

  return hDisplay;
};

export const secondsToHMS = (seconds: number): string => {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;

  const hDisplay = h > 0 ? `${h}h` : '';
  const mDisplay = m > 0 ? `${m}m` : '';
  const sDisplay = s > 0 ? `${s}s` : '';

  return `${hDisplay}${mDisplay}${sDisplay}`;
};

export const generateFutureLocalTime = (secondsToAdd: number): string => {
  const date = new Date(); // Get current date
  date.setSeconds(date.getSeconds() + secondsToAdd); // Add seconds to the current date

  // Format to local time string
  const hours = date.getHours() % 12 || 12; // Get hours (12 hour format), replace 0 with 12
  const minutes = String(date.getMinutes()).padStart(2, '0'); // Get minutes
  const period = date.getHours() >= 12 ? 'PM' : 'AM'; // Get AM/PM

  return `${hours}:${minutes}${period}`;
};

type TruncateMiddleOptions = {
  startChars?: number;
  endChars?: number;
  separator?: string;
};

export const truncateMiddle = (
  text: string,
  { startChars = 10, endChars = 10, separator = '...' }: TruncateMiddleOptions = {},
): string => {
  if (!text || text.length <= startChars + endChars) return text ?? '';
  return `${text.slice(0, startChars)}${separator}${text.slice(-endChars)}`;
};

export const prToDateString = (paymentRequest: string, network: Network) => {
  let dateString: ReturnType<typeof decodeInvoiceString>['timeExpireDateString'];
  try {
    dateString = decodeInvoiceString(
      paymentRequest,
      network as NetworkLibBlink,
    ).timeExpireDateString;
  } catch (e) {
    // biome-ignore lint/suspicious/noConsole: intentional error report when an invoice cannot be decoded
    console.error(e);
  }
  return dateString;
};
