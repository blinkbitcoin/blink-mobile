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

const renderCard = () =>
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
  it('shows nothing before the challenge has started', () => {
    jest.setSystemTime(MAY_1 - 1000);
    const { queryByText } = renderCard();

    expect(queryByText('May Challenge!')).toBeNull();
  });

  it('shows nothing once the challenge is over, and stops counting', () => {
    jest.setSystemTime(JUNE_1 + 1000);
    const { queryByText } = renderCard();

    expect(queryByText('May Challenge!')).toBeNull();
    expect(jest.getTimerCount()).toBe(0);
  });

  it('appears by itself once the start time passes', () => {
    // Hidden, but already ticking: the first tick after the start changes the
    // countdown, and that re-render is what brings the card in.
    jest.setSystemTime(MAY_1 - 1000);
    const { queryByText, getByText } = renderCard();
    expect(queryByText('May Challenge!')).toBeNull();

    act(() => {
      jest.advanceTimersByTime(2000);
    });

    expect(getByText('May Challenge!')).toBeTruthy();
  });

  it('shows the challenge with the time left until June 1', () => {
    // One day, two hours, three minutes and four seconds before the end.
    jest.setSystemTime(JUNE_1 - (86400 + 2 * 3600 + 3 * 60 + 4) * 1000);
    const { getByText } = renderCard();

    expect(getByText('May Challenge!')).toBeTruthy();
    expect(
      getByText(
        'Grow your inner circle by 6 for a chance to win a set of Pizzas on your next Bitcoin Meetup.',
      ),
    ).toBeTruthy();
    expect(getByText('01:02:03:04')).toBeTruthy();
  });

  it('counts down once a second', () => {
    jest.setSystemTime(JUNE_1 - 10_000);
    const { getByText } = renderCard();
    expect(getByText('00:00:00:10')).toBeTruthy();

    act(() => {
      jest.advanceTimersByTime(1000);
    });
    expect(getByText('00:00:00:09')).toBeTruthy();

    act(() => {
      jest.advanceTimersByTime(3000);
    });
    expect(getByText('00:00:00:06')).toBeTruthy();
  });

  it('stops its timer when it goes away', () => {
    jest.setSystemTime(JUNE_1 - 10_000);
    const clearIntervalSpy = jest.spyOn(global, 'clearInterval');
    const { unmount } = renderCard();
    expect(clearIntervalSpy).not.toHaveBeenCalled();

    unmount();

    expect(clearIntervalSpy).toHaveBeenCalledTimes(1);
    clearIntervalSpy.mockRestore();
  });

  it('opens the challenge dialog when tapped', () => {
    jest.setSystemTime(MAY_1 + 1000);
    const view = renderCard();
    expect(view.queryByText('challenge dialog open')).toBeNull();

    // The card reacts on release, after its press-in squeeze.
    const card = view.getByText('May Challenge!');
    fireEvent(card, 'pressIn');
    fireEvent(card, 'pressOut');

    expect(view.getByText('challenge dialog open')).toBeTruthy();
  });
});
