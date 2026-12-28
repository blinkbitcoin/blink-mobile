// react-native-webview: a page inside the app, of a host a story does not reach.
import * as React from 'react';
import { Placeholder } from './placeholder.tsx';

type Props = { style?: unknown };

export const WebView = React.forwardRef(function WebView(
  { style }: Props,
  _ref: React.Ref<object>,
) {
  return <Placeholder name="web page" style={[{ flex: 1 }, style]} />;
});
export default WebView;
