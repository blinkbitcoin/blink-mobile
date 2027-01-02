import { TxDirection, WalletCurrency } from '@app/graphql/generated';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import { IncomingTransactionSplashOverlay } from '@app/screens/receive-bitcoin-screen/incoming-transaction-splash/incoming-transaction-splash-overlay';
import type { ShownSplash } from '@app/screens/receive-bitcoin-screen/incoming-transaction-splash/incoming-transaction-splash-provider';
import { it } from '@jest/globals';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type React from 'react';
import { AccessibilityInfo, Platform } from 'react-native';
import { trigger } from 'react-native-haptic-feedback';
import type { TestInstance } from 'test-renderer';

import { nativeViewRef } from '../../../../__tests__/helpers/native-view-refs';
import { ContextForScreen } from '../../../../__tests__/screens/helper';

/** Every timing that reports back is held here and finished by hand, in order. */
const mockFinishers: ((finished: boolean) => void)[] = [];
jest.mock('react-native-reanimated', () => ({
  __esModule: true,
  ...jest.requireActual('react-native-reanimated'),
  withTiming: (toValue: number, _config?: unknown, callback?: (finished: boolean) => void) => {
    if (callback) mockFinishers.push(callback);
    return toValue;
  },
  withDelay: (_delay: number, animation: unknown) => animation,
  // Styles are not under test, and the worklets carry no dependency array.
  useAnimatedStyle: () => ({}),
  useDerivedValue: () => ({ value: 0 }),
  runOnJS:
    (fn: (...args: unknown[]) => void) =>
    (...args: unknown[]) =>
      fn(...args),
}));

jest.mock('react-native-skia', () => ({
  Canvas: () => null,
  Rect: () => null,
  RadialGradient: () => null,
  vec: (x: number, y: number) => ({ x, y }),
}));

/** A host Modal that keeps its props, with its content mounted only while visible. */
jest.mock('react-native/Libraries/Modal/Modal', () => {
  const ReactActual = jest.requireActual('react');
  const MockModal = (props: { children?: React.ReactNode; visible?: boolean }) =>
    ReactActual.createElement('Modal', props, props.visible ? props.children : null);
  return { __esModule: true, default: MockModal };
});

const splashModal = (): TestInstance => {
  const modals = screen.container.queryAll((node) => node.type === 'Modal');
  if (modals.length !== 1) throw new Error(`expected one Modal, found ${modals.length}`);
  return modals[0];
};

jest.mock('react-native-screens', () => ({
  ...jest.requireActual('react-native-screens'),
  FullWindowOverlay: ({ children }: { children: React.ReactNode }) => children,
}));

jest.mock('@app/hooks/use-display-currency', () => ({
  useDisplayCurrency: () => ({
    formatCurrency: ({ amountInMajorUnits }: { amountInMajorUnits: string }) =>
      `$${Number(amountInMajorUnits).toFixed(2)}`,
    formatMoneyAmount: ({ moneyAmount }: { moneyAmount: { amount: number } }) =>
      `${moneyAmount.amount.toLocaleString('en-US')} SAT`,
  }),
}));

jest.mock('@app/components/success-glow', () => ({ SuccessGlow: () => null }));
jest.mock('@app/components/success-badge', () => ({ SuccessBadge: () => null }));
jest.mock(
  '@app/screens/receive-bitcoin-screen/incoming-transaction-splash/pending-hourglass',
  () => ({ PendingHourglass: () => null }),
);

const mockIsLowEndDevice = jest.fn(() => false);
jest.mock('@app/utils/low-end-device', () => ({
  isLowEndDevice: () => mockIsLowEndDevice(),
}));

/** Counts bursts: the real one plays once per mount. */
const mockConfettiMounts = jest.fn();
jest.mock('@app/components/confetti', () => {
  const { useEffect } = jest.requireActual<typeof import('react')>('react');
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    Confetti: () => {
      useEffect(() => mockConfettiMounts(), []);
      return <View testID="confetti" />;
    },
  };
});

/** One frame: the iris waits a frame after the window is up. */
const FRAME_MS = 16;

const NOW_S = Math.floor(Date.now() / 1000);

const payment = (id: string, amountSats: number): ShownSplash =>
  ({
    transaction: {
      id,
      direction: TxDirection.Receive,
      settlementAmount: amountSats,
      settlementCurrency: WalletCurrency.Btc,
      settlementDisplayAmount: String(amountSats / 1000),
      settlementDisplayCurrency: 'USD',
      createdAt: NOW_S,
      memo: null,
    },
    paymentType: 'lightning',
    createdAtIsSettlement: true,
    amountSats,
    amountHidden: false,
  }) as ShownSplash;

/** Lets the oldest held timing land, as the UI thread would. */
const finishNext = async () => {
  const finish = mockFinishers.shift();
  if (!finish) throw new Error('no timing in flight');
  await act(() => finish(true));
};

describe('IncomingTransactionSplashOverlay', () => {
  const onClose = jest.fn();
  const onDetails = jest.fn();

  const renderOverlay = async (splash: ShownSplash) => {
    const view = await render(
      <ContextForScreen>
        <IncomingTransactionSplashOverlay splash={splash} onClose={onClose} onDetails={onDetails} />
      </ContextForScreen>,
    );
    const rerender = async (next: ShownSplash) =>
      await view.rerender(
        <ContextForScreen>
          <IncomingTransactionSplashOverlay splash={next} onClose={onClose} onDetails={onDetails} />
        </ContextForScreen>,
      );
    return { rerender };
  };

  /** The iris starts the frame after the amount has been measured. */
  const layOutAmount = async () => {
    const amount = await screen.findByTestId('incoming-transaction-splash-amount', {
      includeHiddenElements: true,
    });
    const view = nativeViewRef(amount);
    if (!view) throw new Error('the amount is not a measurable native view');
    view.measureInWindow.mockImplementation((cb) => cb(100, 300, 160, 40));
    await act(() => fireEvent(amount, 'layout', { nativeEvent: { layout: {} } }));
    await act(() => jest.advanceTimersByTime(FRAME_MS));
  };

  const haptic = trigger as jest.Mock;

  beforeAll(() => {
    loadLocale('en');
  });

  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    mockFinishers.length = 0;
    jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => {});
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('lands once, for the newest payment, when two more arrive on its way in', async () => {
    const { rerender } = await renderOverlay(payment('a', 1_000));
    await layOutAmount();
    expect(mockFinishers).toHaveLength(1);

    // B and C arrive while A's iris is still closing.
    await rerender(payment('b', 2_000));
    await rerender(payment('c', 3_000));
    expect(mockFinishers).toHaveLength(1);

    await finishNext();
    expect(haptic).toHaveBeenCalledTimes(1);
    expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledTimes(1);
    expect(screen.getByText(/3,000/, { includeHiddenElements: true })).toBeTruthy();

    await fireEvent.press(screen.getByText('Close', { includeHiddenElements: true }));
    expect(onClose).not.toHaveBeenCalled();

    await act(() => jest.runOnlyPendingTimers());
    await fireEvent.press(screen.getByText('Close'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('keeps the controls off when a payment lands between impact and settle', async () => {
    const { rerender } = await renderOverlay(payment('a', 1_000));
    await layOutAmount();
    await finishNext();

    await rerender(payment('b', 2_000));
    // A's settle would have switched the controls on under B's ring.
    await act(() => jest.runOnlyPendingTimers());
    await fireEvent.press(screen.getByText('Close', { includeHiddenElements: true }));
    expect(onClose).not.toHaveBeenCalled();

    // C arrives while A still fades out: the ring after it takes C.
    await rerender(payment('c', 3_000));
    await finishNext();
    expect(mockFinishers).toHaveLength(1);
    await finishNext();

    expect(haptic).toHaveBeenCalledTimes(2);
    expect(AccessibilityInfo.announceForAccessibility).toHaveBeenLastCalledWith(
      expect.stringContaining('3.00'),
    );
    expect(screen.getByText(/3,000/, { includeHiddenElements: true })).toBeTruthy();

    await act(() => jest.runOnlyPendingTimers());
    await fireEvent.press(screen.getByText('Details'));
    expect(onDetails).toHaveBeenCalledTimes(1);
  });

  it("keeps the inactive controls out of a screen reader's reach", async () => {
    await renderOverlay(payment('a', 1_000));
    await layOutAmount();

    const close = screen.getByText('Close', { includeHiddenElements: true });
    expect(screen.queryByText('Close')).toBeNull();

    await finishNext();
    await act(() => jest.runOnlyPendingTimers());

    expect(screen.getByText('Close')).toBe(close);
  });

  /** Through the iris and the settle: the controls are alive. */
  const landAndSettle = async () => {
    await layOutAmount();
    await finishNext();
    await act(() => jest.runOnlyPendingTimers());
  };

  it('keeps Details off while the payment is not yet in the wallet list', async () => {
    const { rerender } = await renderOverlay({ ...payment('a', 1_000), detailsPending: true });
    await landAndSettle();

    await fireEvent.press(screen.getByText('Details'));
    expect(onDetails).not.toHaveBeenCalled();

    await rerender({ ...payment('a', 1_000), detailsPending: false });
    await fireEvent.press(screen.getByText('Details'));
    expect(onDetails).toHaveBeenCalledWith({ optedOut: false });
  });

  it('leads with the sats, once, before a price is known', async () => {
    await renderOverlay({ ...payment('a', 1_000), unpriced: true });
    await landAndSettle();

    expect(screen.getAllByText('1,000 SAT')).toHaveLength(1);
    expect(screen.queryByText('$1.00')).toBeNull();
  });

  it('holds the iris on Android until the splash window is on screen', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    await renderOverlay(payment('a', 1_000));
    await layOutAmount();
    expect(mockFinishers).toHaveLength(0);

    await act(() => splashModal().props.onShow());
    await act(() => jest.advanceTimersByTime(FRAME_MS));
    expect(mockFinishers).toHaveLength(1);
  });

  it('swallows Android back during the entrance and closes once settled', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    await renderOverlay(payment('a', 1_000));
    await layOutAmount();
    const modal = splashModal;
    await act(() => modal().props.onShow());
    await act(() => jest.advanceTimersByTime(FRAME_MS));

    await act(() => modal().props.onRequestClose());
    expect(onClose).not.toHaveBeenCalled();

    await finishNext();
    await act(() => jest.runOnlyPendingTimers());
    await act(() => modal().props.onRequestClose());

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledWith({ optedOut: false });
  });

  it('reads the payment, Details and Close by name to a screen reader', async () => {
    await renderOverlay(payment('a', 1_000));
    await landAndSettle();

    expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledWith('You received $1.00');
    // An accessible root would fold everything under it into one element.
    expect(screen.getByTestId('incoming-transaction-splash').props.accessible).toBe(false);
    expect(screen.getByLabelText('You received $1.00')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Details' })).toBeTruthy();

    const closes = screen.getAllByRole('button', { name: 'Close' });
    expect(closes).toHaveLength(2);
    for (const close of closes) await fireEvent.press(close);
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('reads the opt-out as a checkbox that follows its state', async () => {
    await renderOverlay(payment('a', 1_000));
    await landAndSettle();

    const optOut = screen.getByRole('checkbox', { name: 'Don’t show me this again' });
    expect(optOut.props.accessibilityState).toMatchObject({ checked: false });

    await fireEvent.press(optOut);
    expect(
      screen.getByRole('checkbox', { name: 'Don’t show me this again' }).props.accessibilityState,
    ).toMatchObject({ checked: true });
  });

  it('reads a hidden amount out once Tap to show reveals it', async () => {
    await renderOverlay({ ...payment('a', 1_000), amountHidden: true });
    await landAndSettle();

    expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledWith('Payment received');
    expect(screen.queryByLabelText(/\$1\.00/)).toBeNull();

    await fireEvent.press(screen.getByRole('button', { name: 'Tap to show' }));

    expect(AccessibilityInfo.announceForAccessibility).toHaveBeenLastCalledWith(
      'You received $1.00',
    );
    expect(screen.getByLabelText('You received $1.00')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Tap to show' })).toBeNull();
  });

  it('shows the fiat amount with the sats under it once priced', async () => {
    await renderOverlay(payment('a', 1_000));
    await landAndSettle();

    expect(screen.getByText('$1.00')).toBeTruthy();
    expect(screen.getByText('1,000 SAT')).toBeTruthy();
  });

  it('bursts confetti as the iris starts, and Close still works under it', async () => {
    await renderOverlay(payment('a', 1_000));
    expect(mockConfettiMounts).not.toHaveBeenCalled();

    await layOutAmount();
    expect(mockConfettiMounts).toHaveBeenCalledTimes(1);
    expect(haptic).not.toHaveBeenCalled();

    await finishNext();
    expect(mockConfettiMounts).toHaveBeenCalledTimes(1);
    expect(haptic).toHaveBeenCalledTimes(1);

    await act(() => jest.runOnlyPendingTimers());
    expect(screen.getByTestId('confetti', { includeHiddenElements: true })).toBeTruthy();
    await fireEvent.press(screen.getByText('Close'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('throws no confetti for a pending on-chain receive', async () => {
    await renderOverlay({ ...payment('a', 1_000), paymentType: 'onchain' } as ShownSplash);
    await landAndSettle();

    expect(screen.getByText('Pending OnChain')).toBeTruthy();
    expect(mockConfettiMounts).not.toHaveBeenCalled();
  });

  it('throws no confetti on a low-end phone, and the entrance still lands', async () => {
    mockIsLowEndDevice.mockReturnValue(true);
    await renderOverlay(payment('a', 1_000));
    await landAndSettle();

    expect(mockConfettiMounts).not.toHaveBeenCalled();
    expect(haptic).toHaveBeenCalledTimes(1);
    expect(screen.getByText('$1.00')).toBeTruthy();
    mockIsLowEndDevice.mockReturnValue(false);
  });

  it('bursts again when a new payment replaces the one shown', async () => {
    const { rerender } = await renderOverlay(payment('a', 1_000));
    await landAndSettle();
    expect(mockConfettiMounts).toHaveBeenCalledTimes(1);

    await rerender(payment('b', 2_000));
    expect(mockConfettiMounts).toHaveBeenCalledTimes(1);
    // The old payment has faded out: the burst starts with the ring closing in.
    await finishNext();
    expect(mockConfettiMounts).toHaveBeenCalledTimes(2);
    await finishNext();

    expect(mockConfettiMounts).toHaveBeenCalledTimes(2);
    expect(screen.getByText(/2,000/, { includeHiddenElements: true })).toBeTruthy();
  });
});
