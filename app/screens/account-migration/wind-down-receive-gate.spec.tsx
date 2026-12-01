import { WindDownReceiveGate } from '@app/screens/account-migration/wind-down-receive-gate';
import { render } from '@testing-library/react-native';
import type React from 'react';
import { Text } from 'react-native';

let mockReceiveBlocked = false;

jest.mock('@app/screens/account-migration/hooks/use-wind-down-receive-blocked', () => ({
  useWindDownReceiveBlocked: () => mockReceiveBlocked,
}));

const mockGoBack = jest.fn();
const mockReplace = jest.fn();
let mockCanGoBack = true;

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({
    canGoBack: () => mockCanGoBack,
    goBack: mockGoBack,
    replace: mockReplace,
  }),
}));

const Child: React.FC = () => <Text testID="child">child</Text>;

describe('WindDownReceiveGate', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockReceiveBlocked = false;
    mockCanGoBack = true;
  });

  it('renders children while receiving stays open, without navigating', async () => {
    const { getByTestId } = await render(
      <WindDownReceiveGate>
        <Child />
      </WindDownReceiveGate>,
    );

    expect(getByTestId('child')).toBeTruthy();
    expect(mockGoBack).not.toHaveBeenCalled();
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('never mounts the screen and bounces back once receiving is blocked', async () => {
    mockReceiveBlocked = true;

    const { queryByTestId } = await render(
      <WindDownReceiveGate>
        <Child />
      </WindDownReceiveGate>,
    );

    expect(queryByTestId('child')).toBeNull();
    expect(mockGoBack).toHaveBeenCalledTimes(1);
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('falls back to the primary stack when there is no screen to go back to', async () => {
    mockReceiveBlocked = true;
    mockCanGoBack = false;

    const { queryByTestId } = await render(
      <WindDownReceiveGate>
        <Child />
      </WindDownReceiveGate>,
    );

    expect(queryByTestId('child')).toBeNull();
    expect(mockReplace).toHaveBeenCalledWith('Primary');
    expect(mockGoBack).not.toHaveBeenCalled();
  });
});
