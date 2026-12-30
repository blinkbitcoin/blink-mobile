import { BlinkErrorBox } from '@app/components/atomic/blink-error-box';
import { WarningBanner } from '@app/components/warning-banner';
import theme from '@app/rne-theme/theme';
import { ThemeProvider } from '@rn-vui/themed';
import { act, render } from '@testing-library/react-native';
import type React from 'react';
import { AccessibilityInfo } from 'react-native';

/** WarningBanner sets its children inside a Text. */
const CHEAPER = 'Lightning would be cheaper';

const wrap = (children: React.ReactNode) => <ThemeProvider theme={theme}>{children}</ThemeProvider>;

/** An error or warning appears without moving focus, so a screen reader must be told. */
describe('inline messages and the screen reader', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => {});
    jest.mocked(AccessibilityInfo.announceForAccessibility).mockClear();
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });
  [true, false].forEach((filled) => {
    it(`speaks an error as it appears (filled: ${filled})`, async () => {
      await render(wrap(<BlinkErrorBox errorMessage="Low funds" filled={filled} announce />));
      await act(() => jest.runAllTimers());

      expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledWith('Low funds');
    });
  });

  it('speaks a changed error once, and not again on a re-render', async () => {
    const { rerender } = await render(wrap(<BlinkErrorBox errorMessage="Low funds" announce />));
    await act(() => jest.runAllTimers());
    await rerender(wrap(<BlinkErrorBox errorMessage="Low funds" announce />));
    await act(() => jest.runAllTimers());
    await rerender(wrap(<BlinkErrorBox errorMessage="Amount too small" announce />));
    await act(() => jest.runAllTimers());

    expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledTimes(2);
    expect(AccessibilityInfo.announceForAccessibility).toHaveBeenLastCalledWith('Amount too small');
  });

  it("speaks a warning banner's text", async () => {
    await render(wrap(<WarningBanner announce>{CHEAPER}</WarningBanner>));
    await act(() => jest.runAllTimers());

    expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledWith(
      'Lightning would be cheaper',
    );
  });

  it('stays quiet unless the screen asks it to speak', async () => {
    await render(wrap(<BlinkErrorBox errorMessage="Low funds" />));
    await render(wrap(<WarningBanner>{CHEAPER}</WarningBanner>));
    await act(() => jest.runAllTimers());

    expect(AccessibilityInfo.announceForAccessibility).not.toHaveBeenCalled();
  });

  /** The last message spoken lives in the box, so a box shown again is a new appearance. */
  it('speaks the same error again when the box is shown again', async () => {
    const { unmount } = await render(wrap(<BlinkErrorBox errorMessage="Low funds" announce />));
    await act(() => jest.runAllTimers());
    await unmount();
    await render(wrap(<BlinkErrorBox errorMessage="Low funds" announce />));
    await act(() => jest.runAllTimers());

    expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledTimes(2);
  });
});
