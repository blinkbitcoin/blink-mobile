// A native view nothing here draws: an empty box, named in the console, so that a missing
// stand-in can be found.
import * as React from 'react';
import { View } from 'react-native-web';

type Props = { children?: React.ReactNode; style?: unknown; testID?: string };

const met = new Set<string>();

export const requireNativeComponent = (name: string) =>
  React.forwardRef(function NativeView(
    { children, style, testID }: Props,
    ref: React.Ref<unknown>,
  ) {
    if (!met.has(name)) {
      met.add(name);
      // biome-ignore lint/suspicious/noConsole: the console is where a run in a browser reports
      console.info(`[web] native view with no web version: ${name}`);
    }
    return (
      <View ref={ref} style={style} testID={testID} dataSet={{ native: name }}>
        {children}
      </View>
    );
  });
export const codegenNativeComponent = requireNativeComponent;
export const codegenNativeCommands = ({ supportedCommands }: { supportedCommands: string[] }) =>
  Object.fromEntries(supportedCommands.map((command) => [command, () => {}]));
export default requireNativeComponent;
