import TypesafeI18n from '@app/i18n/i18n-react';
import { i18nObject } from '@app/i18n/i18n-util';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import { JULY_1_2024_12_AM_UTC_MINUS_6, JUNE_1_2024_12_AM_UTC_MINUS_6 } from '@app/utils/date';
import { ThemeProvider } from '@rn-vui/themed';
import { act, fireEvent, render } from '@testing-library/react-native';

jest.mock('@app/components/atomic/blink-icon', () => ({
  BlinkIcon: () => null,
}));

/** The modal is specified in its own spec; here only the visibility the card hands it
 *  matters, so it renders that as text and exposes its close callback. */
jest.mock('@app/components/june-challenge/modal', () => {
  const ReactNs = jest.requireActual<typeof import('react')>('react');
  const RN = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    JuneChallengeModal: ({
      isVisible,
      setIsVisible,
    }: {
      isVisible: boolean;
      setIsVisible: (v: boolean) => void;
    }) =>
      ReactNs.createElement(
        RN.Text,
        { testID: 'june-modal', onPress: () => setIsVisible(false) },
        isVisible ? 'modal-open' : 'modal-closed',
      ),
  };
});

import { JuneChallengeCard } from '@app/components/june-challenge/card';

loadLocale('en');
const LL = i18nObject('en');

const DAY_MS = 86_400_000;

const renderCard = async () =>
  render(
    <ThemeProvider>
      <TypesafeI18n locale="en">
        <JuneChallengeCard />
      </TypesafeI18n>
    </ThemeProvider>,
  );

/** The async render (and act) leave zero-delay timers of their own behind; running
 *  them leaves only what the card scheduled, which is what the timer counts below are
 *  about. Not wrapped in act, which would schedule another one. */
const flushRenderTimers = () => {
  jest.advanceTimersByTime(0);
};

describe('JuneChallengeCard', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  describe('during the June challenge', () => {
    beforeEach(() => {
      // Exactly 10 days before the challenge ends
      jest.setSystemTime(JULY_1_2024_12_AM_UTC_MINUS_6 - 10 * DAY_MS);
    });

    it('shows the title, description and time left', async () => {
      const { getByText } = await renderCard();

      expect(getByText(LL.Circles.juneChallenge.title())).toBeTruthy();
      expect(getByText(LL.Circles.juneChallenge.description())).toBeTruthy();
      expect(getByText('10:00:00:00')).toBeTruthy();
      expect(getByText('modal-closed')).toBeTruthy();
    });

    it('counts down every second', async () => {
      const { getByText } = await renderCard();

      await act(() => {
        jest.advanceTimersByTime(1000);
      });
      expect(getByText('09:23:59:59')).toBeTruthy();

      await act(() => {
        jest.advanceTimersByTime(61_000);
      });
      expect(getByText('09:23:58:58')).toBeTruthy();
    });

    it('stops the countdown when unmounted', async () => {
      const setSpy = jest.spyOn(global, 'setInterval');
      const clearSpy = jest.spyOn(global, 'clearInterval');
      const { unmount } = await renderCard();
      const intervalId = setSpy.mock.results[0].value;
      flushRenderTimers();
      expect(jest.getTimerCount()).toBe(1);

      await unmount();
      // Unmounting leaves a one-off timer behind; once it has run, a live interval
      // would still be counted
      await act(() => {
        jest.advanceTimersByTime(5000);
      });

      expect(clearSpy).toHaveBeenCalledWith(intervalId);
      flushRenderTimers();
      expect(jest.getTimerCount()).toBe(0);
      setSpy.mockRestore();
      clearSpy.mockRestore();
    });

    it('opens the challenge modal when pressed and lets it close again', async () => {
      const { getByText, getByTestId } = await renderCard();

      await fireEvent(getByText(LL.Circles.juneChallenge.title()), 'pressOut');
      expect(getByText('modal-open')).toBeTruthy();

      await fireEvent.press(getByTestId('june-modal'));
      expect(getByText('modal-closed')).toBeTruthy();
    });
  });

  it('renders nothing before June 2024 even though the countdown ticks', async () => {
    jest.setSystemTime(JUNE_1_2024_12_AM_UTC_MINUS_6 - 1);

    const { toJSON } = await renderCard();

    expect(toJSON()).toBeNull();
    flushRenderTimers();
    // The interval is still scheduled because only the post-challenge case returns early
    expect(jest.getTimerCount()).toBe(1);
  });

  it('renders nothing and schedules no countdown after the challenge ended', async () => {
    jest.setSystemTime(JULY_1_2024_12_AM_UTC_MINUS_6 + 1);

    const { toJSON } = await renderCard();

    expect(toJSON()).toBeNull();
    flushRenderTimers();
    expect(jest.getTimerCount()).toBe(0);
  });
});
