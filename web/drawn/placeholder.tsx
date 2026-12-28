// What a phone draws and a page cannot, as a grey box that says so.
import type { ReactNode } from 'react';
import { Text, View } from 'react-native-web';
export const Placeholder = ({
  name,
  style,
  children,
}: {
  name: string;
  style?: unknown;
  children?: ReactNode;
}) => (
  <View
    dataSet={{ placeholder: name }}
    style={[
      { backgroundColor: '#c9c9d6', alignItems: 'center', justifyContent: 'center', minHeight: 80 },
      style,
    ]}
  >
    <Text style={{ color: '#445' }}>{name} (not drawn in a browser)</Text>
    {children}
  </View>
);
