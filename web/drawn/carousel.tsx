// react-native-reanimated-carousel, as high as its place unless told: a phone gives its inner
// "100%" the space there is, where a browser makes that of a frame without a height nothing.
import type * as React from 'react';
import { Carousel as Drawn } from 'react-native-reanimated-carousel';

export * from 'react-native-reanimated-carousel';

type Props = React.ComponentProps<typeof Drawn>;

export const Carousel = ({ style, ...props }: Props) => (
  <Drawn {...props} style={[{ height: '100%' }, style]} />
);
