import { gql } from '@apollo/client';
import { CardStatus, useCardUpdateMutation } from '@app/graphql/generated';
import { getErrorMessages } from '@app/graphql/utils';
import { useI18nContext } from '@app/i18n/i18n-react';
import { forgetFlowLock } from '@app/screens/card-screen/replace-card-screens/hooks/use-replace-card-flow';
import { toastShow } from '@app/utils/toast';
import { useCallback } from 'react';

gql`
  mutation cardUpdate($input: CardUpdateInput!) {
    cardUpdate(input: $input) {
      id
      status
    }
  }
`;

export const useCardFreeze = () => {
  const [cardUpdateMutation, { loading }] = useCardUpdateMutation();
  const { LL } = useI18nContext();

  const handleFreeze = useCallback(
    async (cardId: string, currentStatus: CardStatus) => {
      const nextStatus =
        currentStatus === CardStatus.Active ? CardStatus.Locked : CardStatus.Active;

      try {
        const { data, error } = await cardUpdateMutation({
          variables: { input: { cardId, status: nextStatus } },
          optimisticResponse: {
            __typename: 'Mutation',
            cardUpdate: { __typename: 'Card', id: cardId, status: nextStatus },
          },
        });

        if (error) {
          toastShow({ message: getErrorMessages(error), LL });
          return;
        }

        /** Only the status asked for takes the card over from a replacement flow's lock:
         *  any other answer left the card as the flow had it. */
        const isStatusSet = data?.cardUpdate?.status === nextStatus;
        if (!isStatusSet) {
          toastShow({ message: LL.CardFlow.CardDashboard.cardUpdateError(), LL });
          return;
        }

        forgetFlowLock(cardId);
      } catch (err) {
        if (err instanceof Error) {
          toastShow({ message: err.message, LL });
        }
      }
    },
    [cardUpdateMutation, LL],
  );

  return { handleFreeze, loading };
};
