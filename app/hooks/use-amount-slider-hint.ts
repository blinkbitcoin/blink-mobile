import { useDevScenario } from '@app/config/dev-scenario';
import { usePersistentStateContext } from '@app/store/persistent-state';
import { useCallback } from 'react';

type AmountSliderHintReturn = {
  /** "Slide to select amount" still shows under the slider. */
  showAmountSliderHint: boolean;
  /** The sender slid to an amount and the send went through: the hint has done its job. */
  markAmountSliderLearned: () => void;
};

export const useAmountSliderHint = (): AmountSliderHintReturn => {
  const { persistentState, updateState } = usePersistentStateContext();
  const devScenario = useDevScenario();
  const isDevLearned = __DEV__ && devScenario === 'send:slider-learned';

  const markAmountSliderLearned = useCallback(() => {
    // Already learned: the same state, so nothing is written again.
    updateState(
      (prev) =>
        prev && (prev.hasLearnedAmountSlider ? prev : { ...prev, hasLearnedAmountSlider: true }),
    );
  }, [updateState]);

  return {
    showAmountSliderHint: !persistentState.hasLearnedAmountSlider && !isDevLearned,
    markAmountSliderLearned,
  };
};
