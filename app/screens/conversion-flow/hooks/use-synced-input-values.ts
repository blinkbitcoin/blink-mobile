import { ConvertInputType } from '@app/components/transfer-amount-input';

import { type Wallet, WalletCurrency } from '@app/graphql/generated';
import type { InputValues } from '@app/screens/conversion-flow/use-convert-money-details';
import { toBtcMoneyAmount, toUsdMoneyAmount } from '@app/types/amounts';
import { useState } from 'react';

type WalletFragment = Pick<Wallet, 'id' | 'balance' | 'walletCurrency'>;

type UseSyncedInputValuesParams = {
  fromWallet?: WalletFragment;
  toWallet?: WalletFragment;
  initialCurrencyInput: Pick<InputValues, 'currencyInput' | 'formattedAmount'>;
};

export const useSyncedInputValues = ({
  fromWallet,
  toWallet,
  initialCurrencyInput,
}: UseSyncedInputValuesParams) => {
  const [inputValues, setInputValues] = useState<InputValues>({
    fromInput: {
      id: ConvertInputType.FROM,
      currency: WalletCurrency.Btc,
      amount: toBtcMoneyAmount(0),
      isFocused: false,
      formattedAmount: '',
    },
    toInput: {
      id: ConvertInputType.TO,
      currency: WalletCurrency.Usd,
      amount: toUsdMoneyAmount(0),
      isFocused: false,
      formattedAmount: '',
    },
    ...initialCurrencyInput,
  });

  // Re-sync the input currencies whenever either wallet (or its currency) changes, including on mount.
  const walletSources = [
    fromWallet,
    fromWallet?.walletCurrency,
    toWallet,
    toWallet?.walletCurrency,
  ] as const;
  const [prevWalletSources, setPrevWalletSources] = useState<typeof walletSources | null>(null);
  if (
    prevWalletSources === null ||
    walletSources.some((value, index) => !Object.is(value, prevWalletSources[index]))
  ) {
    setPrevWalletSources(walletSources);
    if (fromWallet && toWallet) {
      const fromCurrency = fromWallet.walletCurrency;
      const toCurrency = toWallet.walletCurrency;
      setInputValues((prev) => {
        const fromAmount =
          fromCurrency === WalletCurrency.Btc
            ? toBtcMoneyAmount(prev.fromInput.amount.amount)
            : toUsdMoneyAmount(prev.fromInput.amount.amount);
        const toAmount =
          toCurrency === WalletCurrency.Btc
            ? toBtcMoneyAmount(prev.toInput.amount.amount)
            : toUsdMoneyAmount(prev.toInput.amount.amount);

        return {
          ...prev,
          fromInput: {
            ...prev.fromInput,
            currency: fromCurrency,
            amount: fromAmount,
          },
          toInput: {
            ...prev.toInput,
            currency: toCurrency,
            amount: toAmount,
          },
        };
      });
    }
  }

  return { inputValues, setInputValues };
};
