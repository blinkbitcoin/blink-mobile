import { CombinedGraphQLErrors } from '@apollo/client';
import { WalletCurrency } from '@app/graphql/generated';
import type { BtcMoneyAmount } from '@app/types/amounts';
import { getLightningAddress } from '@app/utils/pay-links';
import { bech32 } from 'bech32';

import { getPaymentRequestFullUri, prToDateString } from './helpers';
import {
  type CreatePaymentRequestParams,
  type GetCopyableInvoiceFn,
  type GetFullUriFn,
  Invoice,
  type PaymentRequest,
  type PaymentRequestInformation,
  PaymentRequestState,
  type PaymentRequestStateType,
} from './index.types';

export const createPaymentRequest = (params: CreatePaymentRequestParams): PaymentRequest => {
  let { state, info } = params;
  if (!state) state = PaymentRequestState.Idle;

  const setState = (state: PaymentRequestStateType) => {
    if (state === PaymentRequestState.Loading)
      return createPaymentRequest({ ...params, state, info: undefined });
    return createPaymentRequest({ ...params, state });
  };

  // The hook should setState(Loading) before calling this
  const generateQuote: () => Promise<PaymentRequest> = async () => {
    const { creationData, mutations } = params;
    const pr = { ...creationData }; // clone creation data object

    let info: PaymentRequestInformation | undefined;

    // Default memo
    if (!pr.memo) pr.memo = 'Pay to Blink Wallet User';

    // On Chain BTC
    if (pr.type === Invoice.OnChain) {
      const { data, error } = await mutations.onChainAddressCurrent({
        variables: { input: { walletId: pr.receivingWalletDescriptor.id } },
      });

      if (pr.settlementAmount && pr.settlementAmount.currency !== WalletCurrency.Btc)
        throw new Error('Onchain invoices only support BTC');

      const address = data?.onChainAddressCurrent?.address || undefined;

      const getFullUriFn: GetFullUriFn = ({ uppercase, prefix }) =>
        getPaymentRequestFullUri({
          type: Invoice.OnChain,
          input: address || '',
          amount: pr.settlementAmount?.amount,
          memo: pr.memo,
          uppercase,
          prefix,
        });
      const getCopyableInvoiceFn: GetCopyableInvoiceFn = () => address || '';

      info = {
        data: address
          ? {
              invoiceType: Invoice.OnChain,
              getFullUriFn,
              getCopyableInvoiceFn,
              address,
              amount: pr.settlementAmount as BtcMoneyAmount,
              memo: pr.memo,
            }
          : undefined,
        applicationErrors: data?.onChainAddressCurrent?.errors,
        gqlErrors: CombinedGraphQLErrors.is(error) ? error.errors : undefined,
      };

      // Lightning without Amount (or zero-amount)
    } else if (
      pr.type === Invoice.Lightning &&
      (pr.settlementAmount === undefined || pr.settlementAmount.amount === 0)
    ) {
      const { data, error } = await mutations.lnNoAmountInvoiceCreate({
        variables: {
          input: {
            walletId: pr.receivingWalletDescriptor.id,
            memo: pr.memo,
            expiresIn: pr.expirationTime?.toString(),
          },
        },
      });

      const dateString = prToDateString(
        data?.lnNoAmountInvoiceCreate.invoice?.paymentRequest ?? '',
        pr.network,
      );

      const getFullUriFn: GetFullUriFn = ({ uppercase, prefix }) =>
        getPaymentRequestFullUri({
          type: Invoice.Lightning,
          input: data?.lnNoAmountInvoiceCreate.invoice?.paymentRequest || '',
          amount: pr.settlementAmount?.amount,
          memo: pr.memo,
          uppercase,
          prefix,
        });
      const getCopyableInvoiceFn: GetCopyableInvoiceFn = () => getFullUriFn({});

      info = {
        data: data?.lnNoAmountInvoiceCreate.invoice
          ? {
              invoiceType: Invoice.Lightning,
              ...data?.lnNoAmountInvoiceCreate.invoice,
              expiresAt: dateString ? new Date(dateString) : undefined,
              getCopyableInvoiceFn,
              getFullUriFn,
            }
          : undefined,
        applicationErrors: data?.lnNoAmountInvoiceCreate?.errors,
        gqlErrors: CombinedGraphQLErrors.is(error) ? error.errors : undefined,
      };

      // Lightning with BTC Amount
    } else if (
      pr.type === Invoice.Lightning &&
      pr.settlementAmount &&
      pr.settlementAmount?.currency === WalletCurrency.Btc
    ) {
      const { data, error } = await mutations.lnInvoiceCreate({
        variables: {
          input: {
            walletId: pr.receivingWalletDescriptor.id,
            amount: pr.settlementAmount.amount,
            memo: pr.memo,
            expiresIn: pr.expirationTime?.toString(),
          },
        },
      });

      const dateString = prToDateString(
        data?.lnInvoiceCreate.invoice?.paymentRequest ?? '',
        pr.network,
      );

      const getFullUriFn: GetFullUriFn = ({ uppercase, prefix }) =>
        getPaymentRequestFullUri({
          type: Invoice.Lightning,
          input: data?.lnInvoiceCreate.invoice?.paymentRequest || '',
          amount: pr.settlementAmount?.amount,
          memo: pr.memo,
          uppercase,
          prefix,
        });
      const getCopyableInvoiceFn: GetCopyableInvoiceFn = () => getFullUriFn({});

      info = {
        data: data?.lnInvoiceCreate.invoice
          ? {
              invoiceType: Invoice.Lightning,
              ...data?.lnInvoiceCreate.invoice,
              expiresAt: dateString ? new Date(dateString) : undefined,
              getCopyableInvoiceFn,
              getFullUriFn,
            }
          : undefined,
        applicationErrors: data?.lnInvoiceCreate?.errors,
        gqlErrors: CombinedGraphQLErrors.is(error) ? error.errors : undefined,
      };
      // Lightning with USD Amount
    } else if (
      pr.type === Invoice.Lightning &&
      pr.settlementAmount &&
      pr.settlementAmount?.currency === WalletCurrency.Usd
    ) {
      const { data, error } = await mutations.lnUsdInvoiceCreate({
        variables: {
          input: {
            walletId: pr.receivingWalletDescriptor.id,
            amount: pr.settlementAmount.amount,
            memo: pr.memo,
            expiresIn: pr.expirationTime?.toString(),
          },
        },
      });

      const dateString = prToDateString(
        data?.lnUsdInvoiceCreate.invoice?.paymentRequest ?? '',
        pr.network,
      );

      const getFullUriFn: GetFullUriFn = ({ uppercase, prefix }) =>
        getPaymentRequestFullUri({
          type: Invoice.Lightning,
          input: data?.lnUsdInvoiceCreate.invoice?.paymentRequest || '',
          amount: pr.settlementAmount?.amount,
          memo: pr.memo,
          uppercase,
          prefix,
        });
      const getCopyableInvoiceFn: GetCopyableInvoiceFn = () => getFullUriFn({});

      info = {
        data: data?.lnUsdInvoiceCreate.invoice
          ? {
              invoiceType: Invoice.Lightning,
              ...data?.lnUsdInvoiceCreate.invoice,
              expiresAt: dateString ? new Date(dateString) : undefined,
              getCopyableInvoiceFn,
              getFullUriFn,
            }
          : undefined,
        applicationErrors: data?.lnUsdInvoiceCreate?.errors,
        gqlErrors: CombinedGraphQLErrors.is(error) ? error.errors : undefined,
      };

      // Paycode
    } else if (pr.type === Invoice.PayCode && pr.username) {
      const username = pr.username;
      const queryStringForAmount =
        pr.unitOfAccountAmount === undefined || pr.unitOfAccountAmount.amount === 0
          ? ''
          : `amount=${pr.unitOfAccountAmount?.amount}&currency=${pr.unitOfAccountAmount?.currencyCode}`;

      const lnurl: string = await new Promise((resolve) => {
        resolve(
          bech32.encode(
            'lnurl',
            bech32.toWords(
              Buffer.from(
                `${pr.posUrl}/.well-known/lnurlp/${username}${
                  queryStringForAmount ? `?${queryStringForAmount}` : ''
                }`,
                'utf8',
              ),
            ),
            1500,
          ),
        );
      });

      // To make the page render at loading state
      // (otherwise jittery because encode takes ~10ms on slower phones)
      await new Promise((r) => {
        setTimeout(r, 50);
      });

      const getFullUriFn: GetFullUriFn = ({ uppercase, prefix }) =>
        getPaymentRequestFullUri({
          type: Invoice.PayCode,
          input: lnurl.toUpperCase(),
          uppercase,
          prefix,
        });
      const getCopyableInvoiceFn: GetCopyableInvoiceFn = () =>
        getLightningAddress(pr.lnAddressHostname, username);

      info = {
        data: {
          invoiceType: Invoice.PayCode,
          username,
          getCopyableInvoiceFn,
          getFullUriFn,
        },
        applicationErrors: undefined,
        gqlErrors: undefined,
      };
    } else if (pr.type === Invoice.PayCode && !pr.username) {
      // Can't create paycode payment request for a user with no username set so info will be empty
      return createPaymentRequest({
        ...params,
        state: PaymentRequestState.Created,
        info: undefined,
      });
    } else {
      info = undefined;
      // biome-ignore lint/suspicious/noConsole: deliberate diagnostic log of the unknown payment request before throwing
      console.log(JSON.stringify({ pr }, null, 2));
      throw new Error('Unknown Payment Request Type Encountered - Please Report');
    }

    let state: PaymentRequestStateType = PaymentRequestState.Created;
    if (!info || info.applicationErrors?.length || info.gqlErrors?.length || !info.data) {
      state = PaymentRequestState.Error;
    }

    return createPaymentRequest({ ...params, info, state });
  };

  return { ...params, state, info, generateRequest: generateQuote, setState };
};
