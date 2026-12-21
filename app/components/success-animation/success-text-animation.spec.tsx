import { CompletedTextAnimation } from '@app/components/success-animation/success-text-animation';
import { render } from '@testing-library/react-native';
import { Text } from 'react-native';

type BuilderStep = [string, ...unknown[]];

type MockBuilder = {
  animation: string;
  steps: BuilderStep[];
  callback?: (finished: boolean) => void;
};

const mockRunOnJS = jest.fn((fn: () => void) => fn);

jest.mock('react-native-reanimated', () => {
  const { View: MockView } = jest.requireActual('react-native');
  const builder = (animation: string) => {
    const state: MockBuilder = { animation, steps: [] };
    const chain = {
      get animation() {
        return state.animation;
      },
      get steps() {
        return state.steps;
      },
      get callback() {
        return state.callback;
      },
      duration: (ms: number) => {
        state.steps.push(['duration', ms]);
        return chain;
      },
      springify: () => {
        state.steps.push(['springify']);
        return chain;
      },
      delay: (ms: number) => {
        state.steps.push(['delay', ms]);
        return chain;
      },
      withCallback: (cb: (finished: boolean) => void) => {
        state.steps.push(['withCallback']);
        state.callback = cb;
        return chain;
      },
    };
    return chain;
  };
  return {
    __esModule: true,
    default: { View: MockView },
    runOnJS: (fn: () => void) => mockRunOnJS(fn),
    ZoomInEasyUp: { duration: (ms: number) => builder('ZoomInEasyUp').duration(ms) },
  };
});

const renderAnimation = async (onComplete?: () => void) => {
  const screen = await render(
    <CompletedTextAnimation onComplete={onComplete}>
      <Text>Payment sent</Text>
    </CompletedTextAnimation>,
  );
  // Animated.View is mocked as react-native's View: the one host View in the tree
  const views = screen.container.queryAll((node) => node.type === 'View');
  if (views.length !== 1) throw new Error(`expected one View, found ${views.length}`);
  const entering = views[0].props.entering as MockBuilder;
  return { ...screen, entering };
};

describe('CompletedTextAnimation', () => {
  beforeEach(() => mockRunOnJS.mockClear());

  it('renders its children inside an animated view', async () => {
    const { getByText } = await renderAnimation();

    expect(getByText('Payment sent')).toBeTruthy();
  });

  it('enters with a 3s springy zoom that starts after 50ms and has no callback', async () => {
    const { entering } = await renderAnimation();

    expect(entering.animation).toBe('ZoomInEasyUp');
    expect(entering.steps).toEqual([['duration', 3000], ['springify'], ['delay', 50]]);
    expect(entering.callback).toBeUndefined();
  });

  it('attaches a completion callback when onComplete is given', async () => {
    const { entering } = await renderAnimation(jest.fn());

    expect(entering.steps).toEqual([
      ['duration', 3000],
      ['springify'],
      ['delay', 50],
      ['withCallback'],
    ]);
    expect(entering.callback).toEqual(expect.any(Function));
  });

  it('calls onComplete on the JS thread once the animation finishes', async () => {
    const onComplete = jest.fn();
    const { entering } = await renderAnimation(onComplete);

    expect(entering.callback).toEqual(expect.any(Function));
    entering.callback?.(true);

    expect(mockRunOnJS).toHaveBeenCalledWith(onComplete);
    expect(onComplete).toHaveBeenCalledTimes(1);
  });

  it('does not call onComplete when the animation is interrupted', async () => {
    const onComplete = jest.fn();
    const { entering } = await renderAnimation(onComplete);

    expect(entering.callback).toEqual(expect.any(Function));
    entering.callback?.(false);

    expect(mockRunOnJS).not.toHaveBeenCalled();
    expect(onComplete).not.toHaveBeenCalled();
  });
});
