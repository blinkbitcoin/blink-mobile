import type { RootStackParamList } from '@app/navigation/stack-param-lists';
import { SendBitcoinConfirmationGated } from '@app/screens/send-bitcoin-screen/send-bitcoin-confirmation-gated';
import { useSettledSendHold } from '@app/screens/send-bitcoin-screen/settled-send-hold';
import type { RouteProp } from '@react-navigation/native';
import { act, render, screen } from '@testing-library/react-native';
import type React from 'react';

const mockGateBypass: boolean[] = [];
jest.mock('@app/self-custodial/components', () => {
  const { View } = jest.requireActual('react-native');
  return {
    OfflineGate: ({ bypass, children }: { bypass?: boolean; children: React.ReactNode }) => {
      mockGateBypass.push(Boolean(bypass));
      return <View testID="offline-gate">{children}</View>;
    },
  };
});

/** The screen's view of the hold, captured so a case can take it and ask about the route. */
const mockHold: { current?: ReturnType<typeof useSettledSendHold> } = {};
jest.mock('@app/screens/send-bitcoin-screen/send-bitcoin-confirmation-screen', () => ({
  __esModule: true,
  default: function MockReview() {
    const { Text } = jest.requireActual('react-native');
    mockHold.current = useSettledSendHold();
    return <Text>review</Text>;
  },
}));

const route = {
  key: 'sendBitcoinConfirmation',
  name: 'sendBitcoinConfirmation',
  params: {},
} as unknown as RouteProp<RootStackParamList, 'sendBitcoinConfirmation'>;

beforeEach(() => {
  mockGateBypass.length = 0;
  mockHold.current = undefined;
});

describe('SendBitcoinConfirmationGated', () => {
  it('renders review behind the offline gate, not bypassing it at first', async () => {
    await render(<SendBitcoinConfirmationGated route={route} />);

    expect(screen.getByText('review')).toBeTruthy();
    expect(screen.getByTestId('offline-gate')).toBeTruthy();
    expect(mockGateBypass.at(-1)).toBe(false);
  });

  it('bypasses the gate once a landed send takes the hold', async () => {
    await render(<SendBitcoinConfirmationGated route={route} />);

    await act(async () => {
      mockHold.current?.hold();
    });

    expect(mockGateBypass.at(-1)).toBe(true);
  });

  it('tells the screen whether its route is still mounted', async () => {
    await render(<SendBitcoinConfirmationGated route={route} />);
    const hold = mockHold.current;
    expect(hold?.isRouteLive()).toBe(true);

    await screen.unmount();

    expect(hold?.isRouteLive()).toBe(false);
  });
});
