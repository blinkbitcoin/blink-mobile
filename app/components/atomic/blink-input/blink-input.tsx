import type { InputRef } from '@app/types/themed-input.types';
import { Input, type InputProps, makeStyles } from '@rn-vui/themed';
import * as React from 'react';

const useStyles = makeStyles(({ colors }) => ({
  inputContainerFocused: {
    borderBottomColor: colors.borderStrong,
  },
}));

type BlinkInputProps = {
  initIsFocused?: boolean;
};

const BlinkInputFunction = (props: InputProps & BlinkInputProps, ref: React.Ref<InputRef>) => {
  const styles = useStyles();

  const [isFocused, setIsFocused] = React.useState(props.initIsFocused ?? false);

  return (
    <Input
      {...props}
      inputContainerStyle={[
        props.inputContainerStyle,
        isFocused ? styles.inputContainerFocused : null,
      ]}
      onFocus={(e) => {
        setIsFocused(true);
        props.onFocus?.(e);
      }}
      onBlur={(e) => {
        setIsFocused(false);
        props.onBlur?.(e);
      }}
      ref={ref}
      autoComplete="off"
    />
  );
};

const BlinkInput = React.forwardRef(BlinkInputFunction);

export { BlinkInput };
