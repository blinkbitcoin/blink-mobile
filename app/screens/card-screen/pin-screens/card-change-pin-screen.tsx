import { useAuthGateFailureHandler, useLocalAuthGate } from '@app/hooks/use-local-auth-gate';
import { useI18nContext } from '@app/i18n/i18n-react';
import type { RootStackParamList } from '@app/navigation/stack-param-lists';
import { toastShow } from '@app/utils/toast';
import { StackActions, useNavigation, useRoute } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type React from 'react';
import { useCallback } from 'react';

import { CardPinLayout } from './card-pin-layout';
import { useCardPinUpdate } from './hooks/use-card-pin-update';
import { usePinFlow } from './hooks/use-pin-flow';
import { isWeakPin } from './validate-pin';

/** The current PIN is the first step, as the design draws it. blink-card cannot check
 *  it yet, so device authentication stands in for it and the member starts on the new
 *  PIN. */
const Step = {
  CurrentPin: 1,
  NewPin: 2,
  Confirm: 3,
} as const;

export const CardChangePinScreen: React.FC = () => {
  const { LL } = useI18nContext();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { key: routeKey } = useRoute();
  const { updatePin, loading } = useCardPinUpdate();

  const handleAuthFailure = useAuthGateFailureHandler();

  const authenticated = useLocalAuthGate({
    description: LL.CardFlow.PinScreens.ChangeFlow.biometricDescription(),
    onFailure: handleAuthFailure,
    // Explicit although it is the default: changing the card pin must always
    // demand a configured factor, and the spec pins this down.
    required: true,
  });

  const {
    step,
    storedPin,
    setStoredPin,
    errorMessage,
    resetTrigger,
    showConfirmButton,
    goToNextStep,
    showError,
    confirmPin,
    completeFlow,
    handlePinChange,
  } = usePinFlow({ totalSteps: Step.Confirm, firstStep: Step.NewPin });

  const steps = [
    LL.CardFlow.PinScreens.ChangeFlow.steps.currentPin(),
    LL.CardFlow.PinScreens.ChangeFlow.steps.newPin(),
    LL.CardFlow.PinScreens.ChangeFlow.steps.confirm(),
  ];

  const handlePinComplete = useCallback(
    (pin: string) => {
      if (step === Step.NewPin) {
        if (isWeakPin(pin)) {
          showError(LL.CardFlow.PinScreens.common.weakPin());
          return;
        }
        setStoredPin(pin);
        goToNextStep();
        return;
      }

      if (pin === storedPin) {
        confirmPin();
        return;
      }

      showError(LL.CardFlow.PinScreens.common.pinMismatch());
    },
    [step, storedPin, setStoredPin, goToNextStep, confirmPin, showError, LL],
  );

  const handleConfirm = useCallback(async () => {
    const success = await updatePin(storedPin);
    if (!success) return;

    completeFlow();
    /** Back to where the member came from: the security settings or the card's. The pop
     *  names this screen because the answer can land late, with the app lock on top or
     *  after the member left; a plain `goBack` would close whatever is on top. */
    navigation.dispatch({
      ...StackActions.pop(1),
      source: routeKey,
      target: navigation.getState().key,
    });

    toastShow({
      message: LL.CardFlow.PinScreens.ChangeFlow.pinChangedToast(),
      type: 'success',
      LL,
    });
  }, [updatePin, storedPin, completeFlow, navigation, routeKey, LL]);

  const isNewPinStep = step === Step.NewPin;
  const title = isNewPinStep
    ? LL.CardFlow.PinScreens.ChangeFlow.enterNewPin()
    : LL.CardFlow.PinScreens.common.confirmNewPin();
  const subtitle = isNewPinStep
    ? LL.CardFlow.PinScreens.ChangeFlow.enterNewPinSubtitle()
    : LL.CardFlow.PinScreens.common.confirmPinSubtitle();

  if (!authenticated) return null;

  return (
    <CardPinLayout
      steps={steps}
      currentStep={step}
      title={title}
      subtitle={subtitle}
      errorMessage={errorMessage}
      showConfirmButton={showConfirmButton}
      confirmButtonLabel={LL.common.confirm()}
      loading={loading}
      resetTrigger={resetTrigger}
      onPinComplete={handlePinComplete}
      onPinChange={handlePinChange}
      onConfirm={handleConfirm}
    />
  );
};
