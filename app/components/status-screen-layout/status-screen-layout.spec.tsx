import { StatusScreenLayout } from '@app/components/status-screen-layout';
import { render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';
import { flushEffects } from '../../../__tests__/helpers/flush-effects';
import { ContextForScreen } from '../../../__tests__/screens/helper';

const mockBlinkIcon = jest.fn();
jest.mock('@app/components/atomic/blink-icon', () => ({
  BlinkIcon: (props: { name: string; color?: string }) => {
    mockBlinkIcon(props);
    const { Text } = jest.requireActual('react-native');
    return <Text testID="blink-icon">{props.name}</Text>;
  },
}));

beforeEach(() => {
  mockBlinkIcon.mockClear();
});

describe('StatusScreenLayout', () => {
  it('renders icon and children', async () => {
    await render(
      <ContextForScreen>
        <StatusScreenLayout icon="clock" iconBackgroundColor="#FFF9E5">
          <Text>Loading message</Text>
        </StatusScreenLayout>
      </ContextForScreen>,
    );
    await flushEffects();

    expect(screen.getByText('Loading message')).toBeTruthy();
    expect(screen.getByTestId('blink-icon')).toBeTruthy();
  });

  it('renders without icon background when not provided', async () => {
    await render(
      <ContextForScreen>
        <StatusScreenLayout icon="payment-success">
          <Text>Success</Text>
        </StatusScreenLayout>
      </ContextForScreen>,
    );
    await flushEffects();

    expect(screen.getByText('Success')).toBeTruthy();
  });

  it('renders footer when provided', async () => {
    await render(
      <ContextForScreen>
        <StatusScreenLayout icon="clock" iconBackgroundColor="#FFF9E5" footer={<Text>Footer</Text>}>
          <Text>Content</Text>
        </StatusScreenLayout>
      </ContextForScreen>,
    );
    await flushEffects();

    expect(screen.getByText('Footer')).toBeTruthy();
  });

  it('forwards iconColor to the icon', async () => {
    await render(
      <ContextForScreen>
        <StatusScreenLayout icon="clock" iconColor="#F59E0B">
          <Text>Content</Text>
        </StatusScreenLayout>
      </ContextForScreen>,
    );
    await flushEffects();

    expect(mockBlinkIcon).toHaveBeenCalledWith(expect.objectContaining({ color: '#F59E0B' }));
  });
});
