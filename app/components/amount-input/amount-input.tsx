import { APPROXIMATE_PREFIX } from '@app/config';
import { WalletCurrency } from '@app/graphql/generated';
import { useDisplayCurrency } from '@app/hooks/use-display-currency';
import { useI18nContext } from '@app/i18n/i18n-react';
import type { ConvertMoneyAmount } from '@app/screens/send-bitcoin-screen/payment-details';
import {
  DisplayCurrency,
  isNonZeroMoneyAmount,
  type MoneyAmount,
  type WalletOrDisplayCurrency,
} from '@app/types/amounts';
import { testProps } from '@app/utils/testProps';
import * as React from 'react';

import { AmountInputButton } from './amount-input-button';
import { AmountInputModal } from './amount-input-modal';

export type AmountInputProps = {
  unitOfAccountAmount?: MoneyAmount<WalletOrDisplayCurrency>;
  walletCurrency: WalletCurrency;
  convertMoneyAmount: ConvertMoneyAmount;
  setAmount?: (moneyAmount: MoneyAmount<WalletOrDisplayCurrency>) => void;
  maxAmount?: MoneyAmount<WalletOrDisplayCurrency>;
  maxAmountIsBalance?: boolean;
  minAmount?: MoneyAmount<WalletOrDisplayCurrency>;
  canSetAmount?: boolean;
  isSendingMax?: boolean;
  showValuesIfDisabled?: boolean;
  big?: boolean;
};

export const AmountInput: React.FC<AmountInputProps> = ({
  unitOfAccountAmount,
  walletCurrency,
  setAmount,
  maxAmount,
  maxAmountIsBalance,
  minAmount,
  convertMoneyAmount,
  canSetAmount = true,
  isSendingMax = false,
  showValuesIfDisabled = true,
  big = true,
}) => {
  const [isSettingAmount, setIsSettingAmount] = React.useState(false);
  const { formatMoneyAmount, getSecondaryAmountIfCurrencyIsDifferent } = useDisplayCurrency();
  const { LL } = useI18nContext();

  const onSetAmount = (amount: MoneyAmount<WalletOrDisplayCurrency>) => {
    setAmount?.(amount);
    setIsSettingAmount(false);
  };

  let formattedPrimaryAmount: string | undefined;
  let formattedSecondaryAmount: string | undefined;

  if (isNonZeroMoneyAmount(unitOfAccountAmount)) {
    const isBtcDenominatedUsdWalletAmount =
      walletCurrency === WalletCurrency.Usd && unitOfAccountAmount.currency === WalletCurrency.Btc;

    const primaryAmount = convertMoneyAmount(unitOfAccountAmount, DisplayCurrency);

    formattedPrimaryAmount = formatMoneyAmount({
      moneyAmount: primaryAmount,
    });

    const secondaryAmount = getSecondaryAmountIfCurrencyIsDifferent({
      primaryAmount,
      walletAmount: convertMoneyAmount(unitOfAccountAmount, walletCurrency),
      displayAmount: convertMoneyAmount(unitOfAccountAmount, DisplayCurrency),
    });

    formattedPrimaryAmount = formatMoneyAmount({
      moneyAmount: primaryAmount,
      isApproximate: isBtcDenominatedUsdWalletAmount && !secondaryAmount,
    });

    formattedSecondaryAmount =
      secondaryAmount &&
      formatMoneyAmount({
        moneyAmount: secondaryAmount,
        isApproximate:
          isBtcDenominatedUsdWalletAmount && secondaryAmount.currency === WalletCurrency.Usd,
      });
  }

  if (isSendingMax && formattedPrimaryAmount)
    formattedPrimaryAmount = `${APPROXIMATE_PREFIX} ${formattedPrimaryAmount} (${LL.SendBitcoinScreen.max()})`;

  const onPressInputButton = () => {
    setIsSettingAmount(true);
  };

  return (
    <>
      <AmountInputButton
        placeholder={LL.AmountInputButton.tapToSetAmount()}
        onPress={canSetAmount ? onPressInputButton : undefined}
        value={formattedPrimaryAmount}
        iconName="pencil"
        secondaryValue={formattedSecondaryAmount}
        disabled={!canSetAmount}
        primaryTextTestProps={'Amount Input Button Amount'}
        showValuesIfDisabled={showValuesIfDisabled}
        big={big}
        {...testProps('Amount Input Button')}
      />
      <AmountInputModal
        moneyAmount={unitOfAccountAmount}
        isOpen={isSettingAmount}
        walletCurrency={walletCurrency}
        convertMoneyAmount={convertMoneyAmount}
        onSetAmount={onSetAmount}
        maxAmount={maxAmount}
        maxAmountIsBalance={maxAmountIsBalance}
        minAmount={minAmount}
        close={() => setIsSettingAmount(false)}
      />
    </>
  );
};
