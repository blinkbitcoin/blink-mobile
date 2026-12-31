import { Receipt, type ReceiptProps } from '@app/screens/send-bitcoin-screen/receipt';
import React from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import type { ViewShotRef } from 'react-native-view-shot';

/**
 * What Share captures: the shared receipt, filled from a transaction. It is drawn off
 * screen as wide as the screen and as tall as its content, and only mounted while the
 * capture runs.
 */
export const TransactionReceipt = React.forwardRef<ViewShotRef, ReceiptProps>((props, ref) => {
  const window = useWindowDimensions();

  return (
    <View style={[styles.offScreen, { left: window.width, width: window.width }]}>
      <Receipt ref={ref} {...props} />
    </View>
  );
});

TransactionReceipt.displayName = 'TransactionReceipt';

const styles = StyleSheet.create({
  offScreen: {
    position: 'absolute',
    top: 0,
  },
});
