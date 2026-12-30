import { ConvertInputType } from '@app/components/transfer-amount-input';
import {
  type CardCurrency,
  type MoneyAmount,
  toWalletAmount,
  type WalletOrDisplayCurrency,
} from '@app/types/amounts';

import type { TransferWallet } from './hooks/use-transfer-wallets';
import { type TransferBalance, transferPillHandlers } from './transfer-balances';
import type { InputField, InputValues } from './use-convert-money-details';

type TransferSides = { fromWallet: TransferWallet; toWallet: TransferWallet };

type Params = TransferSides & {
  sides: Record<TransferBalance, TransferWallet | undefined>;
  balances: readonly TransferBalance[];
  destination: CardCurrency | undefined;
  uiLocked: boolean;
  inputValues: InputValues;
  setWallets: (sides: TransferSides) => void;
  setFocusedInputValues: (input: InputField) => void;
  setLockFormattingInputId: (id: InputField['id'] | null) => void;
  setIsTyping: (isTyping: boolean) => void;
  setSelectedPercent: (percent: number | null) => void;
  setInitialAmount: (amount: MoneyAmount<WalletOrDisplayCurrency>) => void;
  /** The amount Review validates and sends. */
  setMoneyAmount: (amount: MoneyAmount<WalletOrDisplayCurrency>) => void;
  /** Keeps a new source for the next visit, as the flip does. */
  saveSource: (source: TransferWallet) => void;
};

/**
 * The pills that switch a side of the Transfer to another balance. Another balance on
 * either side starts the amount over in the new source, focused there, since the one
 * typed was in the other balance's currency, and the digits typed next must mean what
 * the number pad starts from. The amount Review sends is cleared with it. A new source is
 * kept for the next visit, outside a top-up of the card.
 */
export const transferSideSwitch = ({
  fromWallet,
  toWallet,
  sides,
  balances,
  destination,
  uiLocked,
  inputValues,
  setWallets,
  setFocusedInputValues,
  setLockFormattingInputId,
  setIsTyping,
  setSelectedPercent,
  setInitialAmount,
  setMoneyAmount,
  saveSource,
}: Params) => {
  const restartWith = (next: TransferSides) => {
    const currency = next.fromWallet.walletCurrency;
    const zeroFromAmount = toWalletAmount({ amount: 0, currency });
    const isSourceChanged = next.fromWallet.kind !== fromWallet.kind;
    /** A top-up of the card picks where its funds come from, not the Transfer's way
     *  round, so it saves nothing. */
    const isSourceSaved = isSourceChanged && destination === undefined;
    setSelectedPercent(null);
    setLockFormattingInputId(null);
    setIsTyping(false);
    setWallets(next);
    if (isSourceSaved) saveSource(next.fromWallet);
    setFocusedInputValues({
      ...inputValues.fromInput,
      id: ConvertInputType.FROM,
      isFocused: true,
      currency,
      amount: zeroFromAmount,
    });
    setInitialAmount(zeroFromAmount);
    /** Cleared at once, not when the number pad settles: Review right after the switch
     *  has no amount to send. */
    setMoneyAmount(zeroFromAmount);
  };

  return transferPillHandlers({
    balances,
    destination,
    pair: { from: fromWallet.kind, to: toWallet.kind },
    sides,
    isLocked: uiLocked,
    onChange: restartWith,
  });
};
