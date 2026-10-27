import { NotificationCardUI } from '@app/components/notifications/notification-card-ui';
import { useTwoFactorEnforcement } from '@app/custodial/providers/two-factor-enforcement';
import type { RootStackParamList } from '@app/navigation/stack-param-lists';
import type { TwoFactorPrompt, TwoFactorReminderReason } from '@app/types/two-factor-enforcement';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type React from 'react';
import { useCallback, useEffect } from 'react';

type TwoFactorHomeCardProps = {
  prompt: TwoFactorPrompt;
  /** Why the card is up, for the prompt that reports one. */
  reason?: TwoFactorReminderReason;
  title: string;
  text: string;
  buttonLabel: string;
  /** The prompt's own dismissal, which the X hands to. */
  onDismiss: () => void;
};

/**
 * A two-factor prompt on the home, as a card: it reports itself as shown to the
 * enforcement, which counts the impressions, and its button opens the setup, told which
 * prompt opened it and why it was up. What sets one prompt apart from another is its
 * copy and its dismissal.
 */
export const TwoFactorHomeCard: React.FC<TwoFactorHomeCardProps> = ({
  prompt,
  reason,
  title,
  text,
  buttonLabel,
  onDismiss,
}) => {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { markPromptShown } = useTwoFactorEnforcement();

  useEffect(() => {
    markPromptShown(prompt, reason);
  }, [markPromptShown, prompt, reason]);

  const handleSet = useCallback(() => {
    navigation.navigate('twoFactorSetup', { prompt, reason });
  }, [navigation, prompt, reason]);

  return (
    <NotificationCardUI
      title={title}
      text={text}
      action={handleSet}
      dismissAction={onDismiss}
      buttonLabel={buttonLabel}
    />
  );
};
