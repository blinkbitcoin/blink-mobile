import { gql } from '@apollo/client';
import {
  useLnInvoiceCreateMutation,
  useLnNoAmountInvoiceCreateMutation,
  useLnUsdInvoiceCreateMutation,
  useOnChainAddressCurrentMutation,
  WalletCurrency,
} from '@app/graphql/generated';
import useDeviceLocation from '@app/hooks/use-device-location';
import { useDollarBalanceGated } from '@app/hooks/use-dollar-balance-restricted';
import type { MoneyAmount, WalletOrDisplayCurrency } from '@app/types/amounts';
import type { BtcWalletDescriptor } from '@app/types/wallets.types';
import { useCallback, useMemo, useRef, useState } from 'react';

import {
  type BaseCreatePaymentRequestCreationDataParams,
  Invoice,
  type InvoiceType,
  type PaymentRequestCreationData,
} from '../payment/index.types';
import { createPaymentRequestCreationData } from '../payment/payment-request-creation-data';
import { useInvoiceLifecycle } from './use-invoice-lifecycle';
import { useWalletResolution, type WalletResolution } from './use-wallet-resolution';

gql`
  mutation lnNoAmountInvoiceCreate($input: LnNoAmountInvoiceCreateInput!) {
    lnNoAmountInvoiceCreate(input: $input) {
      errors {
        message
      }
      invoice {
        createdAt
        paymentHash
        paymentRequest
        paymentStatus
        externalId
      }
    }
  }

  mutation lnInvoiceCreate($input: LnInvoiceCreateInput!) {
    lnInvoiceCreate(input: $input) {
      errors {
        message
      }
      invoice {
        createdAt
        paymentHash
        paymentRequest
        paymentStatus
        externalId
        satoshis
      }
    }
  }

  mutation lnUsdInvoiceCreate($input: LnUsdInvoiceCreateInput!) {
    lnUsdInvoiceCreate(input: $input) {
      errors {
        message
      }
      invoice {
        createdAt
        paymentHash
        paymentRequest
        paymentStatus
        externalId
        satoshis
      }
    }
  }
`;

const DEFAULT_EXPIRATION_MINUTES: Record<WalletCurrency, number> = {
  [WalletCurrency.Btc]: 1440, // 24h
  [WalletCurrency.Usd]: 5,
};

const createInitialPaymentRequestCreationData = (
  wallets: WalletResolution | null | undefined,
  isDollarBalanceGated: boolean,
): PaymentRequestCreationData<WalletCurrency> | null => {
  if (!wallets?.convertMoneyAmount) return null;

  const { defaultWallet, bitcoinWallet, username, posUrl, lnAddressHostname, network } = wallets;

  if (!defaultWallet || !bitcoinWallet) return null;

  const effectiveDefaultWallet = isDollarBalanceGated ? bitcoinWallet : defaultWallet;
  const defaultWalletDescriptor = {
    currency: effectiveDefaultWallet.walletCurrency,
    id: effectiveDefaultWallet.id,
  };

  const bitcoinWalletDescriptor = {
    currency: bitcoinWallet.walletCurrency,
    id: bitcoinWallet.id,
  } as BtcWalletDescriptor;

  const isBtcDefault = defaultWalletDescriptor.currency === WalletCurrency.Btc;
  const initialType = username && isBtcDefault ? Invoice.PayCode : Invoice.Lightning;

  const initialPRParams: BaseCreatePaymentRequestCreationDataParams<WalletCurrency> = {
    type: initialType,
    defaultWalletDescriptor,
    bitcoinWalletDescriptor,
    convertMoneyAmount: wallets.convertMoneyAmount,
    username: username || undefined,
    posUrl,
    lnAddressHostname,
    network,
    expirationTime: DEFAULT_EXPIRATION_MINUTES[defaultWalletDescriptor.currency],
  };
  return createPaymentRequestCreationData(initialPRParams);
};

export const usePaymentRequest = () => {
  const wallets = useWalletResolution();
  const isDollarBalanceGated = useDollarBalanceGated();
  const { loading: locationLoading } = useDeviceLocation();

  const [lnNoAmountInvoiceCreate] = useLnNoAmountInvoiceCreateMutation();
  const [lnUsdInvoiceCreate] = useLnUsdInvoiceCreateMutation();
  const [lnInvoiceCreate] = useLnInvoiceCreateMutation();
  const [onChainAddressCurrent] = useOnChainAddressCurrentMutation();

  const [prcd, setPRCD] = useState<PaymentRequestCreationData<WalletCurrency> | null>(null);
  const [memoChangeText, setMemoChangeText] = useState<string | null>(null);

  const expirationPerWallet = useRef({ ...DEFAULT_EXPIRATION_MINUTES });

  /**
   * Creation data is built once, during render, as soon as the wallets are ready, and
   * then follows the account username. Both are guarded so the render settles.
   */
  if (prcd === null) {
    /** Wait until country detection settles so a restricted user never gets a USD invoice first. */
    const initial = locationLoading
      ? null
      : createInitialPaymentRequestCreationData(wallets, isDollarBalanceGated);
    if (initial) setPRCD(initial);
  } else if (prcd && wallets?.username && wallets.username !== prcd.username) {
    setPRCD(prcd.setUsername(wallets.username));
  }

  const mutations = useMemo(
    () => ({
      lnNoAmountInvoiceCreate,
      lnUsdInvoiceCreate,
      lnInvoiceCreate,
      onChainAddressCurrent,
    }),
    [lnNoAmountInvoiceCreate, lnUsdInvoiceCreate, lnInvoiceCreate, onChainAddressCurrent],
  );

  const { pr, regenerateInvoice, expiresInSeconds } = useInvoiceLifecycle(prcd, mutations);

  const setType = useCallback((type: InvoiceType) => {
    setPRCD((current) => (current ? current.setType(type) : current));
  }, []);

  const setMemo = useCallback(() => {
    setPRCD((current) => {
      if (current?.setMemo) {
        return current.setMemo(memoChangeText || '');
      }
      return current;
    });
  }, [memoChangeText]);

  const switchReceivingWallet = useCallback(
    (type: InvoiceType, walletCurrency: WalletCurrency) => {
      setPRCD((current) => {
        if (!current?.setReceivingWalletDescriptor) return current;

        const updated = current.setType(type);
        if (!updated?.setReceivingWalletDescriptor) return updated;

        if (
          updated.expirationTime !== undefined &&
          updated.receivingWalletDescriptor.currency !== walletCurrency
        ) {
          expirationPerWallet.current[updated.receivingWalletDescriptor.currency] =
            updated.expirationTime;
        }

        const wallet =
          walletCurrency === WalletCurrency.Btc ? wallets?.bitcoinWallet : wallets?.usdWallet;
        if (!wallet) return updated;

        const withWallet = updated.setReceivingWalletDescriptor({
          id: wallet.id,
          currency: walletCurrency,
        });

        if (withWallet?.setExpirationTime) {
          return withWallet.setExpirationTime(expirationPerWallet.current[walletCurrency]);
        }
        return withWallet ?? updated;
      });
    },
    [wallets?.bitcoinWallet, wallets?.usdWallet],
  );

  const setAmount = useCallback((amount: MoneyAmount<WalletOrDisplayCurrency>) => {
    setPRCD((current) => {
      if (current?.setAmount) {
        return current.setAmount(amount);
      }
      return current;
    });
  }, []);

  const setExpirationTime = useCallback((expirationTime: number) => {
    setPRCD((current) => {
      if (current?.setExpirationTime) {
        expirationPerWallet.current[current.receivingWalletDescriptor.currency] = expirationTime;
        return current.setExpirationTime(expirationTime);
      }
      return current;
    });
  }, []);

  if (!prcd) return null;

  return {
    ...prcd,
    ...pr,
    pr,
    setType,
    setMemo,
    switchReceivingWallet,
    setAmount,
    setExpirationTime,
    regenerateInvoice,
    expiresInSeconds,
    memoChangeText,
    setMemoChangeText,
    feesInformation: wallets?.feesInformation,
    btcWalletId: wallets?.bitcoinWallet?.id,
    usdWalletId: wallets?.usdWallet?.id,
    lnAddressHostname: wallets?.lnAddressHostname ?? '',
  };
};
