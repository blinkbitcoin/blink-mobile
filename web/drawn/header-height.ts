// Android's toolbar, which the browser's non-native stack does not draw: 56 plus the safe area.
export const getDefaultHeaderHeight = (_layout: unknown, _modal: boolean, topInset: number) =>
  56 + topInset;
