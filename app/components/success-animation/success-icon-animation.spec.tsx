import { SuccessIconAnimation } from '@app/components/success-animation/success-icon-animation';
import { render } from '@testing-library/react-native';
import { Text } from 'react-native';

type BuilderStep = [string, ...unknown[]];

type MockBuilder = { animation: string; steps: BuilderStep[] };

jest.mock('react-native-reanimated', () => {
  const { View: MockView } = jest.requireActual('react-native');
  const builder = (animation: string) => {
    const steps: BuilderStep[] = [];
    const chain = {
      animation,
      steps,
      duration: (ms: number) => {
        steps.push(['duration', ms]);
        return chain;
      },
      springify: () => {
        steps.push(['springify']);
        return chain;
      },
      delay: (ms: number) => {
        steps.push(['delay', ms]);
        return chain;
      },
    };
    return chain;
  };
  return {
    __esModule: true,
    default: { View: MockView },
    PinwheelIn: { duration: (ms: number) => builder('PinwheelIn').duration(ms) },
  };
});

describe('SuccessIconAnimation', () => {
  it('renders its children inside an animated view', async () => {
    const { getByText } = await render(
      <SuccessIconAnimation>
        <Text>Paid</Text>
      </SuccessIconAnimation>,
    );

    expect(getByText('Paid')).toBeTruthy();
  });

  it('enters with a 3s springy pinwheel that starts after 50ms', async () => {
    const screen = await render(
      <SuccessIconAnimation>
        <Text>Paid</Text>
      </SuccessIconAnimation>,
    );

    const views = screen.container.queryAll((node) => node.type === 'View');
    expect(views).toHaveLength(1);
    const entering = views[0].props.entering as MockBuilder;
    expect(entering.animation).toBe('PinwheelIn');
    expect(entering.steps).toEqual([['duration', 3000], ['springify'], ['delay', 50]]);
  });
});
