import CustomModal from '@app/components/custom-modal/custom-modal';
import { useDisplayCurrency } from '@app/hooks/use-display-currency';
import { useI18nContext } from '@app/i18n/i18n-react';
import { toBtcMoneyAmount } from '@app/types/amounts';
import { Text } from '@rn-vui/themed';
import type React from 'react';

import type { CardMoveConfirmation } from './hooks/use-card-move-confirmation';

type Props = {
  /** The held move's question, or undefined when nothing is held. */
  confirmation?: CardMoveConfirmation;
  onConfirm: () => void;
  /** Sends again the earlier withdrawal blink-card never answered, in place of this one. */
  onRetryEarlier?: () => void;
  onDismiss: () => void;
};

/**
 * Asks the member whether to send a card move anyway: the last top-up is with support and
 * may still reach the Card Balance, with its amount, or the last move can't be checked.
 * Either way, sending this one may move both. For a last withdrawal blink-card never
 * answered, the member sends that one again or this one in its place.
 */
export const CardMoveConfirmationModal: React.FC<Props> = ({
  confirmation,
  onConfirm,
  onRetryEarlier,
  onDismiss,
}) => {
  const { LL } = useI18nContext();
  const { formatMoneyAmount } = useDisplayCurrency();
  const formatSats = (amountSats: number) =>
    formatMoneyAmount({ moneyAmount: toBtcMoneyAmount(amountSats) });

  const isVisible = confirmation !== undefined;
  const pendingAmountSats = confirmation?.pendingAmountSats;
  const earlierAmountSats = confirmation?.earlierAmountSats;
  const isEarlierWithdrawalQuestion =
    earlierAmountSats !== undefined && onRetryEarlier !== undefined;

  if (isEarlierWithdrawalQuestion) {
    return (
      <CustomModal
        isVisible={isVisible}
        toggleModal={onDismiss}
        title={LL.CardFlow.CardBalanceTransfer.earlierTransferUnansweredTitle()}
        body={
          <Text type="p2">
            {LL.CardFlow.CardBalanceTransfer.earlierTransferUnanswered({
              amount: formatSats(earlierAmountSats),
            })}
          </Text>
        }
        primaryButtonTitle={LL.CardFlow.CardBalanceTransfer.retryEarlierTransfer()}
        primaryButtonOnPress={onRetryEarlier}
        secondaryButtonTitle={LL.CardFlow.CardBalanceTransfer.sendThisOneInstead()}
        secondaryButtonOnPress={onConfirm}
      />
    );
  }

  const message =
    pendingAmountSats === undefined
      ? LL.CardFlow.CardBalanceTransfer.earlierTransferUnreadable()
      : LL.CardFlow.CardBalanceTransfer.earlierTopUpWithSupport({
          amount: formatSats(pendingAmountSats),
        });

  return (
    <CustomModal
      isVisible={isVisible}
      toggleModal={onDismiss}
      title={LL.CardFlow.CardBalanceTransfer.sendAnywayTitle()}
      body={<Text type="p2">{message}</Text>}
      primaryButtonTitle={LL.CardFlow.CardBalanceTransfer.sendAnyway()}
      primaryButtonOnPress={onConfirm}
      secondaryButtonTitle={LL.common.cancel()}
      secondaryButtonOnPress={onDismiss}
    />
  );
};
