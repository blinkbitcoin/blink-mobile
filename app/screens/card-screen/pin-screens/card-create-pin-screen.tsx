import { CardActivationStep } from '@app/graphql/generated';
import { useCardActivation } from '@app/hooks';
import { useInFlightGuard } from '@app/hooks/use-in-flight-guard';
import { useI18nContext } from '@app/i18n/i18n-react';
import { toastShow } from '@app/utils/toast';
import type React from 'react';
import { useCallback, useRef, useSyncExternalStore } from 'react';

import { CardPinLayout } from './card-pin-layout';
import { useCardPinUpdate } from './hooks/use-card-pin-update';
import { usePinFlow } from './hooks/use-pin-flow';
import { isWeakPin } from './validate-pin';

const Step = {
  SetPin: 1,
  Confirm: 2,
} as const;

export const CardCreatePinScreen: React.FC = () => {
  const { LL } = useI18nContext();
  const { updatePin, loading } = useCardPinUpdate();
  const { moveOn } = useCardActivation({
    step: CardActivationStep.Pin,
  });
  /** One PIN at a time, from the press until the member has moved on: the activation's
   *  first read may still be out once the PIN is set, and Confirm must not set it
   *  again meanwhile. */
  const { run, isRunning, subscribe } = useInFlightGuard();
  const isConfirming = useSyncExternalStore(subscribe, isRunning);
  const isConfirmBusy = loading || isConfirming;
  /** A PIN set stays set: when moving on was held because something covered the screen,
   *  confirming again only moves on. */
  const isPinSetRef = useRef(false);
  const rememberPinSet = () => {
    isPinSetRef.current = true;
  };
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
  } = usePinFlow({ totalSteps: Step.Confirm });

  const steps = [
    LL.CardFlow.PinScreens.CreateFlow.steps.setPin(),
    LL.CardFlow.PinScreens.CreateFlow.steps.confirm(),
  ];

  const handlePinComplete = useCallback(
    (pin: string) => {
      if (step === Step.SetPin) {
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

  const handleConfirm = useCallback(
    () =>
      run(async () => {
        if (!isPinSetRef.current) {
          const success = await updatePin(storedPin);
          if (!success) return;

          rememberPinSet();
          completeFlow();
          toastShow({
            message: LL.CardFlow.PinScreens.CreateFlow.pinCreatedToast(),
            type: 'success',
            LL,
          });
        }

        /** On through the activation while it is underway, back to the card settings
         *  otherwise. */
        await moveOn(
          CardActivationStep.Pin,
          { isPinSet: true },
          { outsideFlow: 'cardSettingsScreen' },
        );
      }),
    [run, updatePin, storedPin, completeFlow, moveOn, LL],
  );

  const titles = [
    LL.CardFlow.PinScreens.CreateFlow.enterYourPin(),
    LL.CardFlow.PinScreens.common.confirmNewPin(),
  ];

  const subtitles = [
    LL.CardFlow.PinScreens.CreateFlow.enterPinSubtitle(),
    LL.CardFlow.PinScreens.common.confirmPinSubtitle(),
  ];

  return (
    <CardPinLayout
      steps={steps}
      currentStep={step}
      title={titles[step - 1]}
      subtitle={subtitles[step - 1]}
      errorMessage={errorMessage}
      showConfirmButton={showConfirmButton}
      confirmButtonLabel={LL.common.confirm()}
      loading={isConfirmBusy}
      resetTrigger={resetTrigger}
      onPinComplete={handlePinComplete}
      onPinChange={handlePinChange}
      onConfirm={handleConfirm}
    />
  );
};
