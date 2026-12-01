import { MayChallengeCard } from '@app/components/may-challenge/card';
import TypesafeI18n from '@app/i18n/i18n-react';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import { ThemeProvider } from '@rn-vui/themed';
import { act, fireEvent, render } from '@testing-library/react-native';

// The dialog has its own spec; here it only reports whether it was opened.
jest.mock('@app/components/may-challenge/modal', () => {
  const { Text } = jest.requireActual('react-native');
  return {
    MayChallengeModal: ({ isVisible }: { isVisible: boolean }) =>
      isVisible ? <Text>challenge dialog open</Text> : null,
  };
});

loadLocale('en');

// Midnight in El Salvador (UTC-6) is 06:00 UTC.
const MAY_1 = Date.UTC(2024, 4, 1, 6, 0, 0);
const JUNE_1 = Date.UTC(2024, 5, 1, 6, 0, 0);

const renderCard = async () =>
  render(
    <ThemeProvider>
      <TypesafeI18n locale="en">
        <MayChallengeCard />
      </TypesafeI18n>
    </ThemeProvider>,
  );

beforeEach(() => {
  jest.useFakeTimers();
});

afterEach(() => {
  jest.useRealTimers();
});

describe('MayChallengeCard', () => {
  it('shows nothing before the challenge has started', async () => {
    jest.setSystemTime(MAY_1 - 1000);
    const { queryByText } = await renderCard();

    expect(queryByText('May Challenge!')).toBeNull();
  });

  it('shows nothing once the challenge is over, and stops counting', async () => {
    jest.setSystemTime(JUNE_1 + 1000);
    /** The countdown ticks on an interval. `jest.getTimerCount()` cannot tell it apart from the
     *  timers the async test renderer itself leaves scheduled, so watch for the interval. */
    const setIntervalSpy = jest.spyOn(global, 'setInterval');
    const { queryByText } = await renderCard();

    expect(queryByText('May Challenge!')).toBeNull();
    expect(setIntervalSpy).not.toHaveBeenCalled();
    setIntervalSpy.mockRestore();
  });

  it('appears by itself once the start time passes', async () => {
    // Hidden, but already ticking: the first tick after the start changes the
    // countdown, and that re-render is what brings the card in.
    jest.setSystemTime(MAY_1 - 1000);
    const { queryByText, getByText } = await renderCard();
    expect(queryByText('May Challenge!')).toBeNull();

    await act(() => {
      jest.advanceTimersByTime(2000);
    });

    expect(getByText('May Challenge!')).toBeTruthy();
  });

  it('shows the challenge with the time left until June 1', async () => {
    // One day, two hours, three minutes and four seconds before the end.
    jest.setSystemTime(JUNE_1 - (86400 + 2 * 3600 + 3 * 60 + 4) * 1000);
    const { getByText } = await renderCard();

    expect(getByText('May Challenge!')).toBeTruthy();
    expect(
      getByText(
        'Grow your inner circle by 6 for a chance to win a set of Pizzas on your next Bitcoin Meetup.',
      ),
    ).toBeTruthy();
    expect(getByText('01:02:03:04')).toBeTruthy();
  });

  it('counts down once a second', async () => {
    jest.setSystemTime(JUNE_1 - 10_000);
    const { getByText } = await renderCard();
    expect(getByText('00:00:00:10')).toBeTruthy();

    await act(() => {
      jest.advanceTimersByTime(1000);
    });
    expect(getByText('00:00:00:09')).toBeTruthy();

    await act(() => {
      jest.advanceTimersByTime(3000);
    });
    expect(getByText('00:00:00:06')).toBeTruthy();
  });

  it('stops its timer when it goes away', async () => {
    jest.setSystemTime(JUNE_1 - 10_000);
    const clearIntervalSpy = jest.spyOn(global, 'clearInterval');
    const { unmount } = await renderCard();
    expect(clearIntervalSpy).not.toHaveBeenCalled();

    await unmount();

    expect(clearIntervalSpy).toHaveBeenCalledTimes(1);
    clearIntervalSpy.mockRestore();
  });

  it('opens the challenge dialog when tapped', async () => {
    jest.setSystemTime(MAY_1 + 1000);
    const view = await renderCard();
    expect(view.queryByText('challenge dialog open')).toBeNull();

    // The card reacts on release, after its press-in squeeze.
    const card = view.getByText('May Challenge!');
    await fireEvent(card, 'pressIn');
    await fireEvent(card, 'pressOut');

    expect(view.getByText('challenge dialog open')).toBeTruthy();
  });
});
