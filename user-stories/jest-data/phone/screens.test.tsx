/*
 * What a phone tells the screens of a stack as it moves them, in which order and when, with
 * react-native-screens as the app uses it. A clock of the test's own says when: nothing here
 * waits for a transition.
 */
import { act, render, screen } from '@testing-library/react-native';
import { Platform, Text } from 'react-native';
import { Screen, ScreenContainer, type ScreenProps, ScreenStack } from 'react-native-screens';
import { factoryReset, phone } from './phone';

const ANDROID = Platform.OS === 'android';
const EVENTS = ['onWillAppear', 'onAppear', 'onWillDisappear', 'onDisappear'] as const;
const SAID = {
  onWillAppear: 'comes',
  onAppear: 'is there',
  onWillDisappear: 'goes',
  onDisappear: 'is gone',
};

let told: string[] = [];
/** What was told since this was last asked. */
const heard = (): string[] => told.splice(0);
const passes = (ms: number) => act(async () => jest.advanceTimersByTime(ms));

const page = (name: string, props: Partial<ScreenProps> = {}) => (
  <Screen
    key={name}
    {...Object.fromEntries(
      EVENTS.map((event) => [event, () => told.push(`${name} ${SAID[event]}`)]),
    )}
    {...props}
  >
    {props.children ?? <Text>{name}</Text>}
  </Screen>
);
const stack = (...pages: React.ReactElement[]) => <ScreenStack>{pages}</ScreenStack>;
/** A stack that has come to rest on its first screens, with what they were told put aside. */
const atRest = async (drawn: React.ReactElement) => {
  await render(drawn);
  await passes(1000);
  heard();
};

beforeEach(() => {
  factoryReset();
  phone().platform = Platform.OS as 'android' | 'ios';
  jest.useFakeTimers();
  told = [];
});
afterEach(() => void jest.useRealTimers());

describe('a stack of screens', () => {
  it('has its first screen there at once, told after it is drawn', async () => {
    await render(stack(page('Home')));
    expect(heard()).toEqual([]);
    await passes(ANDROID ? 20 : 0);
    expect(heard()).toEqual(['Home comes', 'Home is there']);
    expect(phone().running.moving.size).toBe(0);
  });

  it('moves a pushed screen in over the one that was there', async () => {
    const ms = ANDROID ? 450 : 350;
    await atRest(stack(page('Home')));
    await screen.rerender(stack(page('Home'), page('Settings')));
    await passes(0);
    expect(heard()).toEqual(['Home goes', 'Settings comes']);
    await passes(ms - 1);
    expect(heard()).toEqual([]);
    expect(phone().running.moving.size).toBe(2);
    await passes(1);
    expect(heard()).toEqual(['Home is gone', 'Settings is there']);
    expect(phone().running.moving.size).toBe(0);
  });

  it('tells the screen under a popped one that it is back, and the popped one nothing', async () => {
    await atRest(stack(page('Home'), page('Settings')));
    await screen.rerender(stack(page('Home')));
    await passes(1000);
    expect(heard()).toEqual(['Home comes', 'Home is there']);
  });

  it('tells a screen that leaves but is kept that it is gone', async () => {
    await atRest(stack(page('Home'), page('Settings')));
    await screen.rerender(stack(page('Home'), page('Settings', { activityState: 0 })));
    await passes(1000);
    expect(heard()).toEqual(['Settings goes', 'Home comes', 'Settings is gone', 'Home is there']);
  });

  it('moves a screen in in the place of one it replaces', async () => {
    await atRest(stack(page('Home'), page('Login')));
    await screen.rerender(stack(page('Home'), page('Balances')));
    await passes(1000);
    expect(heard()).toEqual(['Balances comes', 'Balances is there']);
  });

  it('says nothing of a screen put under the one that is showing', async () => {
    await atRest(stack(page('Settings')));
    await screen.rerender(stack(page('Home'), page('Settings')));
    await passes(1000);
    expect(heard()).toEqual([]);
  });

  it('stays quiet while none of its screens may show', async () => {
    await render(stack(page('Home', { activityState: 0 })));
    await passes(1000);
    expect(heard()).toEqual([]);
  });

  it('turns back a push that is taken back half way', async () => {
    await atRest(stack(page('Home')));
    await screen.rerender(stack(page('Home'), page('Settings')));
    await passes(100);
    await screen.rerender(stack(page('Home'), page('Settings', { activityState: 0 })));
    await passes(1000);
    // Neither move was over, so Home never was gone and Settings never was there.
    expect(heard()).toEqual(['Home goes', 'Settings comes', 'Settings goes', 'Home comes']);
  });

  it('tells a screen that goes away in the middle of a move nothing more', async () => {
    await atRest(stack(page('Home')));
    await screen.rerender(stack(page('Home'), page('Settings')));
    await passes(100);
    heard();
    await screen.unmount();
    await passes(1000);
    expect(heard()).toEqual([]);
    expect(phone().running.moving.size).toBe(0);
  });

  it('hands over an event the app may keep, and moves a screen that listens to none', async () => {
    const kept: unknown[] = [];
    const listening = {
      onAppear: (event: { persist: () => void }) => {
        event.persist();
        kept.push(event);
      },
    } as unknown as Partial<ScreenProps>;
    await render(stack(<Screen key="Quiet" />, page('Home', listening)));
    await passes(1000);
    expect(kept).toHaveLength(1);
  });

  it('shows a screen presented as a modal as the top one', async () => {
    const sheet = page('Sheet', { stackPresentation: 'modal', isNativeStack: true });
    await atRest(stack(page('Home')));
    await screen.rerender(stack(page('Home'), sheet));
    await passes(1000);
    expect(heard()).toEqual(['Home goes', 'Sheet comes', 'Home is gone', 'Sheet is there']);
  });
});

describe('how long a move takes', () => {
  /** How long a screen with these settings takes to come in: when it says it is there. */
  const comingIn = async (props: Partial<ScreenProps>): Promise<number> => {
    await atRest(stack(page('Home')));
    await screen.rerender(stack(page('Home'), page('Next', props)));
    for (let ms = 0; ms <= 1000; ms += 1) {
      jest.advanceTimersByTime(ms === 0 ? 0 : 1);
      if (heard().includes('Next is there')) return ms;
    }
    throw new Error('the screen never came in');
  };

  it.each<[string, Partial<ScreenProps>, number, number]>([
    ['the default', { stackAnimation: 'default' }, 450, 350],
    ['none', { stackAnimation: 'none' }, 20, 0],
    ['a fade', { stackAnimation: 'fade' }, 150, 500],
    ['a fade of its own length', { stackAnimation: 'fade', transitionDuration: 200 }, 150, 200],
    ['a slide from the right', { stackAnimation: 'slide_from_right' }, 400, 500],
    ['one Android has no file for', { stackAnimation: 'flip' }, 450, 500],
  ])('with %s animation', async (_what, props, android, iphone) => {
    expect(await comingIn(props)).toBe(ANDROID ? android : iphone);
  });

  it('is the leaving screen’s to say on the way back', async () => {
    await atRest(stack(page('Home'), page('Next', { stackAnimation: 'fade' })));
    await screen.rerender(stack(page('Home')));
    await passes(ANDROID ? 149 : 499);
    expect(heard()).toEqual(['Home comes']);
    await passes(1);
    expect(heard()).toEqual(['Home is there']);
  });
});

describe('a stack in a screen of another', () => {
  const inner = (...pages: React.ReactElement[]) => page('Tabs', { children: stack(...pages) });

  it('has its top screen told what the screen around it is told', async () => {
    await render(stack(inner(page('List'), page('Detail'))));
    await passes(1000);
    expect(heard()).toEqual(['Tabs comes', 'Detail comes', 'Tabs is there', 'Detail is there']);
    await screen.rerender(stack(inner(page('List'), page('Detail')), page('Over')));
    await passes(1000);
    expect(heard()).toEqual([
      'Tabs goes',
      'Detail goes',
      'Over comes',
      'Tabs is gone',
      'Detail is gone',
      'Over is there',
    ]);
  });

  it('moves its own screens while the one around it stays', async () => {
    await atRest(stack(inner(page('List'))));
    await screen.rerender(stack(inner(page('List'), page('Detail'))));
    await passes(1000);
    expect(heard()).toEqual(['List goes', 'Detail comes', 'List is gone', 'Detail is there']);
  });

  it('has nothing to tell while it is empty', async () => {
    await render(stack(inner()));
    await passes(1000);
    expect(heard()).toEqual(['Tabs comes', 'Tabs is there']);
  });

  it('tells the last screen it had nothing more once that is taken out', async () => {
    await atRest(stack(inner(page('List'))));
    await screen.rerender(stack(inner()));
    await screen.rerender(stack(inner(), page('Over')));
    await passes(1000);
    expect(heard()).toEqual(['Tabs goes', 'Over comes', 'Tabs is gone', 'Over is there']);
  });

  it('is no longer told once it is gone', async () => {
    await atRest(stack(inner(page('List'))));
    await screen.rerender(stack(page('Tabs'), page('Over')));
    await passes(1000);
    expect(heard()).toEqual(['Tabs goes', 'Over comes', 'Tabs is gone', 'Over is there']);
  });
});

it('tells a tab nothing, whichever is open and wherever the tabs are', async () => {
  const tabs = (open: number) => (
    <ScreenContainer>
      {['Home', 'Map'].map((name, at) => page(name, { activityState: at === open ? 2 : 0 }))}
    </ScreenContainer>
  );
  await render(tabs(0));
  await screen.rerender(tabs(1));
  await passes(1000);
  expect(heard()).toEqual([]);
  await screen.rerender(stack(page('Primary', { children: tabs(1) })));
  await passes(1000);
  expect(heard()).toEqual(['Primary comes', 'Primary is there']);
});
