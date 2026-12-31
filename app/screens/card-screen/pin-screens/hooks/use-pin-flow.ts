import type { RootStackParamList } from '@app/navigation/stack-param-lists';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useCallback, useEffect, useRef, useState } from 'react';

type UsePinFlowOptions = {
  totalSteps: number;
  /** The step the member starts on, for a flow whose earlier steps are met elsewhere. */
  firstStep?: number;
};

const FIRST_STEP = 1;

export const usePinFlow = ({ totalSteps, firstStep = FIRST_STEP }: UsePinFlowOptions) => {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();

  const [step, setStep] = useState(firstStep);
  const [storedPin, setStoredPin] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [resetTrigger, setResetTrigger] = useState(0);
  const [showConfirmButton, setShowConfirmButton] = useState(false);
  const isCompleteRef = useRef(false);

  const goToNextStep = useCallback(() => {
    setResetTrigger((prev) => prev + 1);
    setStep((prev) => prev + 1);
  }, []);

  const showError = useCallback((message: string) => {
    setResetTrigger((prev) => prev + 1);
    setErrorMessage(message);
  }, []);

  const confirmPin = useCallback(() => {
    setShowConfirmButton(true);
  }, []);

  const completeFlow = useCallback(() => {
    isCompleteRef.current = true;
  }, []);

  const handlePinChange = useCallback(() => {
    if (errorMessage) setErrorMessage('');
    if (showConfirmButton) setShowConfirmButton(false);
  }, [errorMessage, showConfirmButton]);

  const goToPreviousStep = useCallback(() => {
    if (step === firstStep) return false;

    setErrorMessage('');
    setResetTrigger((prev) => prev + 1);
    setShowConfirmButton(false);

    if (step === totalSteps) setStoredPin('');

    setStep((prev) => prev - 1);
    return true;
  }, [step, firstStep, totalSteps]);

  useEffect(() => {
    return () => {
      setStoredPin('');
    };
  }, []);

  useEffect(() => {
    return navigation.addListener('beforeRemove', (e) => {
      if (isCompleteRef.current) return;

      if (goToPreviousStep()) {
        e.preventDefault();
      }
    });
  }, [navigation, goToPreviousStep]);

  return {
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
  };
};
