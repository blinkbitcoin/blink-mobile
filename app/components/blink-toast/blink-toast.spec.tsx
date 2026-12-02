import { BlinkToast } from '@app/components/blink-toast/blink-toast';
import { render } from '@testing-library/react-native';

jest.mock('react-native-toast-message', () => {
  const { View } = jest.requireActual('react-native');
  const MockToast = (_props: { config: Record<string, unknown> }) => <View testID="toast" />;
  MockToast.show = jest.fn();
  MockToast.hide = jest.fn();

  return {
    __esModule: true,
    default: MockToast,
    SuccessToast: ({ text1 }: { text1: string }) => {
      const { Text } = jest.requireActual('react-native');
      return <Text>{text1}</Text>;
    },
    ErrorToast: ({ text1 }: { text1: string }) => {
      const { Text } = jest.requireActual('react-native');
      return <Text>{text1}</Text>;
    },
    WarningToast: ({ text1 }: { text1: string }) => {
      const { Text } = jest.requireActual('react-native');
      return <Text>{text1}</Text>;
    },
  };
});

describe('BlinkToast', () => {
  it('renders without crashing', async () => {
    const { getByTestId } = await render(<BlinkToast />);
    expect(getByTestId('toast')).toBeTruthy();
  });
});
