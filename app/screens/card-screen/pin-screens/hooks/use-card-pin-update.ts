import { gql } from '@apollo/client';
import { getDevScenario } from '@app/config/dev-scenario';
import { useCardPinUpdateMutation } from '@app/graphql/generated';
import { getErrorMessages } from '@app/graphql/utils';
import { useCardData } from '@app/hooks';
import { useI18nContext } from '@app/i18n/i18n-react';
import { useCardEncryption } from '@app/screens/card-screen/hooks';
import { encryptPin } from '@app/screens/card-screen/utils';
import { toastShow } from '@app/utils/toast';
import { useCallback } from 'react';

gql`
  mutation cardPinUpdate($input: CardPinUpdateInput!) {
    cardPinUpdate(input: $input)
  }
`;

export const useCardPinUpdate = () => {
  const [cardPinUpdateMutation, { loading: mutationLoading }] = useCardPinUpdateMutation();
  const { fetchPublicKey, loading: publicKeyLoading } = useCardEncryption();
  const { pinCard } = useCardData();
  const { LL } = useI18nContext();

  const updatePin = useCallback(
    async (pin: string): Promise<boolean> => {
      const cardId = pinCard?.id;
      if (!cardId) {
        toastShow({ message: LL.CardFlow.PinScreens.common.cardNotFound(), LL });
        return false;
      }

      const devScenario = __DEV__ ? getDevScenario() : null;
      if (devScenario?.startsWith('card:')) {
        if (devScenario === 'card:pin-error') {
          toastShow({ message: LL.CardFlow.PinScreens.common.pinUpdateFailed(), LL });
          return false;
        }
        return true;
      }

      try {
        const { data: publicKeyData } = await fetchPublicKey();
        const publicKeyPem = publicKeyData?.cardEncryptionPublicKey;
        if (!publicKeyPem) {
          toastShow({
            message: LL.CardFlow.PinScreens.common.pinUpdateFailed(),
            LL,
          });
          return false;
        }

        const { encryptedPin, iv, sessionId } = encryptPin(pin, publicKeyPem);

        const { data, error } = await cardPinUpdateMutation({
          variables: { input: { cardId, encryptedPin, iv, sessionId } },
        });

        if (error) {
          toastShow({ message: getErrorMessages(error), LL });
          return false;
        }

        if (!data?.cardPinUpdate) {
          toastShow({
            message: LL.CardFlow.PinScreens.common.pinUpdateFailed(),
            LL,
          });
          return false;
        }

        return true;
      } catch (err) {
        if (err instanceof Error) {
          toastShow({ message: err.message, LL });
        }
        return false;
      }
    },
    [cardPinUpdateMutation, fetchPublicKey, pinCard, LL],
  );

  return { updatePin, loading: mutationLoading || publicKeyLoading };
};
