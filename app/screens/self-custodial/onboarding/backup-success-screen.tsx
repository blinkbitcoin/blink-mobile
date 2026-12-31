import { SUCCESS_SHORT_HOLD_MS, SuccessScreen } from '@app/components/success-screen';
import { useI18nContext } from '@app/i18n/i18n-react';
import { isBackwardAction, type RootStackParamList } from '@app/navigation/stack-param-lists';
import {
  CommonActions,
  type RouteProp,
  StackActions,
  useNavigation,
  useRoute,
} from '@react-navigation/native';
import type React from 'react';
import { useCallback, useEffect } from 'react';

type SuccessRouteProp = RouteProp<RootStackParamList, 'selfCustodialBackupSuccess'>;

export const BackupSuccessScreen: React.FC = () => {
  const { LL } = useI18nContext();
  const navigation = useNavigation();
  const params = useRoute<SuccessRouteProp>().params;
  const reBackup = params?.reBackup ?? false;
  const customMessage = params?.message;
  const returnToTransactionId = params?.returnToTransactionId;

  /** Never clears the migration checkpoint: a standalone backup by another account must
   *  not wipe a pending migration, and a completed migration already cleared its own. */
  const navigateToHome = useCallback(() => {
    navigation.dispatch(CommonActions.reset({ index: 0, routes: [{ name: 'Primary' }] }));
  }, [navigation]);

  /** A backup started from a transaction's note to self popup goes back to that
   *  transaction, so the user can carry on with their note. */
  const leave = useCallback(() => {
    if (!returnToTransactionId) {
      navigateToHome();
      return;
    }
    navigation.dispatch(
      StackActions.popTo('transactionDetail', { txid: returnToTransactionId }, { merge: true }),
    );
  }, [navigation, navigateToHome, returnToTransactionId]);

  /** Every way here lands with the work done and only this screen's exit ahead, which
   *  leaving clears. So the user's back exits at once rather than back
   *  into a flow that is over: a restore's terms, with the account already active. The
   *  swipe, which the native stack cannot refuse, is switched off in the route options. */
  useEffect(
    () =>
      navigation.addListener('beforeRemove', (event) => {
        if (!isBackwardAction(event.data.action)) return;
        event.preventDefault();
        leave();
      }),
    [navigation, leave],
  );

  const fallbackMessage = reBackup
    ? LL.common.success()
    : LL.BackupScreen.ManualBackup.Success.title();

  const message = customMessage ?? fallbackMessage;

  return <SuccessScreen title={message} holdMs={SUCCESS_SHORT_HOLD_MS} onHoldEnd={leave} />;
};
