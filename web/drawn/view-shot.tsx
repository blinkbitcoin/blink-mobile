// react-native-view-shot: a picture of a part of the screen. A page cannot take one of itself,
// so the file is there to be shared or saved, and what it shows is one grey dot.
import * as React from 'react';
import { View } from 'react-native-web';

const PICTURE =
  'data:image/gif;base64,R0lGODlhAQABAIAAAMLCwgAAACH5BAAAAAAALAAAAAABAAEAAAICRAEAOw==';

export const captureRef = async (): Promise<string> => PICTURE;

const ViewShot = ({ ref, ...props }: { ref?: React.Ref<object> }) => {
  React.useImperativeHandle(ref, () => ({ capture: captureRef }));
  return <View {...props} />;
};
export default ViewShot;
