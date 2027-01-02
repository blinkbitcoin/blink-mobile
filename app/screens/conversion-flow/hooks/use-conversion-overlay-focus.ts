import { ConvertInputType } from '@app/components/transfer-amount-input';
import { findBtcSuffixIndex } from '@app/screens/conversion-flow/btc-format';
import type {
  InputField,
  InputValues,
} from '@app/screens/conversion-flow/use-convert-money-details';
import { useCallback } from 'react';

type FocusableInputRef = {
  focus: () => void;
  setNativeProps: (props: { selection: { start: number; end: number } }) => void;
};

type Params = {
  uiLocked: boolean;
  lockFormattingInputId: InputField['id'] | null;
  setLockFormattingInputId: (id: InputField['id'] | null) => void;
  setIsTyping: (v: boolean) => void;
  inputFormattedValues: InputValues | null;
  inputValues: InputValues;
  renderValue: (id: InputField['id']) => string | undefined;
  fromInputRef: React.RefObject<FocusableInputRef | null>;
  toInputRef: React.RefObject<FocusableInputRef | null>;
  setFocusedInputValues: React.Dispatch<React.SetStateAction<InputField | null>>;
};

export const useConversionOverlayFocus = ({
  uiLocked,
  lockFormattingInputId,
  setLockFormattingInputId,
  setIsTyping,
  inputFormattedValues,
  inputValues,
  renderValue,
  fromInputRef,
  toInputRef,
  setFocusedInputValues,
}: Params) => {
  const handleInputPress = useCallback(
    (id: InputField['id']) => {
      if (uiLocked) return;

      if (lockFormattingInputId && lockFormattingInputId !== id) {
        setLockFormattingInputId(null);
      }
      setIsTyping(false);

      const ref = id === ConvertInputType.FROM ? fromInputRef : toInputRef;
      const value = renderValue(id) ?? '';
      const pos = findBtcSuffixIndex(value);
      const inputToFocus =
        id === ConvertInputType.FROM
          ? (inputFormattedValues?.fromInput ?? inputValues.fromInput)
          : (inputFormattedValues?.toInput ?? inputValues.toInput);

      setFocusedInputValues({ ...inputToFocus });
      ref.current?.focus();
      ref.current?.setNativeProps({ selection: { start: pos, end: pos } });
    },
    [
      uiLocked,
      lockFormattingInputId,
      setLockFormattingInputId,
      setIsTyping,
      inputFormattedValues,
      inputValues,
      renderValue,
      fromInputRef,
      toInputRef,
      setFocusedInputValues,
    ],
  );

  const focusPhysically = useCallback(
    (id: InputField['id']) => {
      const ref = id === ConvertInputType.FROM ? fromInputRef : toInputRef;
      const value = renderValue(id) ?? '';
      const pos = findBtcSuffixIndex(value);
      ref.current?.focus();
      ref.current?.setNativeProps({ selection: { start: pos, end: pos } });
    },
    [renderValue, fromInputRef, toInputRef],
  );

  return { handleInputPress, focusPhysically };
};
