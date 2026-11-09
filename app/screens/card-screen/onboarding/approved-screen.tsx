import { CardStatusLayout } from '@app/components/card-screen';
import { useCardData } from '@app/hooks';
import { useI18nContext } from '@app/i18n/i18n-react';
import type { RootStackParamList } from '@app/navigation/stack-param-lists';
import { CommonActions, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type React from 'react';
import { useAddToWallet } from '../hooks/use-add-to-wallet';
import { isCardFrozen } from '../utils/card-display';

export const CardApprovedScreen: React.FC = () => {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { LL } = useI18nContext();
  const { card, hasPhysicalCard } = useCardData();
  const { canAddToWallet, isAdding, addToWallet } = useAddToWallet(card?.id, card?.lastFour);

  const handlePrimaryButtonPress = () => {
    if (hasPhysicalCard) {
      navigation.dispatch(CommonActions.navigate('cardDashboardScreen'));
      return;
    }
    navigation.dispatch(CommonActions.navigate('orderCardScreen'));
  };

  return (
    <CardStatusLayout
      title={LL.CardFlow.CardStatus.CardApproved.title()}
      subtitle={LL.CardFlow.CardStatus.CardApproved.subtitle()}
      buttonLabel={
        hasPhysicalCard
          ? LL.CardFlow.CardStatus.CardApproved.buttonLabelDashboard()
          : LL.CardFlow.CardStatus.CardApproved.buttonLabel()
      }
      onPrimaryButtonPress={handlePrimaryButtonPress}
      iconName="check-badge"
      cardId={card?.id}
      cardNumber={card?.lastFour}
      isFrozen={card ? isCardFrozen(card.status) : false}
      showAddToWallet={canAddToWallet}
      onAddToWallet={addToWallet}
      isAddingToWallet={isAdding}
    />
  );
};
