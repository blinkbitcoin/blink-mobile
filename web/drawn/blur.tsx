// @react-native-community/blur, with the browser's own blur.
import type { ReactNode } from 'react';
import { View } from 'react-native-web';

type Props = { blurAmount?: number; style?: unknown; children?: ReactNode };

export const BlurView = ({ blurAmount = 10, style, children }: Props) => (
  <View style={[style, { backdropFilter: `blur(${blurAmount}px)` }]}>{children}</View>
);
export const VibrancyView = BlurView;
