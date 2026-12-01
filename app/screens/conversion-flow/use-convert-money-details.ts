import type { ConvertInputType } from '@app/components/transfer-amount-input';

import type { Wallet } from '@app/graphql/generated';
import { useDisplayCurrency } from '@app/hooks/use-display-currency';
import {
  DisplayCurrency,
  type MoneyAmount,
  type WalletOrDisplayCurrency,
} from '@app/types/amounts';
import React, { useCallback } from 'react';

import { usePriceConversion } from '../../hooks/use-price-conversion';

type WalletFragment = Pick<Wallet, 'id' | 'balance' | 'walletCurrency'>;

type UseConvertMoneyDetailsParams = {
  initialFromWallet: WalletFragment;
  initialToWallet: WalletFragment;
};
export type TInputCurrency = (typeof ConvertInputType)[keyof typeof ConvertInputType];
export interface InputField {
  id: TInputCurrency;
  currency: WalletOrDisplayCurrency;
  amount: MoneyAmount<WalletOrDisplayCurrency>;
  isFocused: boolean;
  formattedAmount: string;
}

export interface InputValues {
  fromInput: InputField;
  toInput: InputField;
  currencyInput: InputField;
  formattedAmount: string;
}

export const useConvertMoneyDetails = (params?: UseConvertMoneyDetailsParams) => {
  const { convertMoneyAmount, convertMoneyAmountWithRounding } = usePriceConversion();
  const { zeroDisplayAmount } = useDisplayCurrency();

  const [wallets, _setWallets] = React.useState<
    | {
        fromWallet: WalletFragment;
        toWallet: WalletFragment;
      }
    | undefined
  >(() => {
    if (params) {
      // if the from wallet is empty, swap the wallets
      if (params.initialFromWallet.balance === 0) {
        return {
          fromWallet: params.initialToWallet,
          toWallet: params.initialFromWallet,
        };
      }
      return {
        fromWallet: params.initialFromWallet,
        toWallet: params.initialToWallet,
      };
    }
    return undefined;
  });
  const [moneyAmount, setMoneyAmount] =
    React.useState<MoneyAmount<WalletOrDisplayCurrency>>(zeroDisplayAmount);

  const setWallets = useCallback(
    (wallets: { fromWallet: WalletFragment; toWallet: WalletFragment }) => {
      _setWallets(wallets);
    },
    [],
  );

  if (!wallets || !convertMoneyAmount || !convertMoneyAmountWithRounding) {
    return {
      moneyAmount,
      setMoneyAmount,
      setWallets,
      displayAmount: undefined,
      settlementSendAmount: undefined,
      settlementReceiveAmount: undefined,
      toggleAmountCurrency: undefined,
      convertMoneyAmount: undefined,
      fromWallet: undefined,
      toWallet: undefined,
      canToggleWallet: false,
      toggleWallet: undefined,
      isValidAmount: false,
    } as const;
  }

  const { fromWallet, toWallet } = wallets;

  const toggleAmountCurrency = () => {
    setMoneyAmount(
      convertMoneyAmount(
        moneyAmount,
        moneyAmount.currency === DisplayCurrency ? fromWallet.walletCurrency : DisplayCurrency,
      ),
    );
  };

  const toggleWallet = {
    canToggleWallet: true,
    toggleWallet: () => {
      setWallets({
        fromWallet: wallets.toWallet,
        toWallet: wallets.fromWallet,
      });
      setMoneyAmount(convertMoneyAmount(moneyAmount, DisplayCurrency));
    },
  } as const;

  const settlementSendAmount = convertMoneyAmount(moneyAmount, fromWallet.walletCurrency);
  const settlementReceiveAmount = convertMoneyAmount(moneyAmount, toWallet.walletCurrency);
  const settlementReceiveAmountRoundedDown = convertMoneyAmountWithRounding(
    moneyAmount,
    toWallet.walletCurrency,
    Math.floor,
  );

  return {
    moneyAmount,
    setMoneyAmount,
    displayAmount: convertMoneyAmount(moneyAmount, DisplayCurrency),
    setWallets,
    settlementSendAmount,
    settlementReceiveAmount,
    toggleAmountCurrency,
    convertMoneyAmount,
    fromWallet,
    toWallet,
    isValidAmount:
      settlementSendAmount.amount <= fromWallet.balance &&
      settlementSendAmount.amount > 0 &&
      settlementReceiveAmountRoundedDown.amount > 0,
    ...toggleWallet,
  };
};
