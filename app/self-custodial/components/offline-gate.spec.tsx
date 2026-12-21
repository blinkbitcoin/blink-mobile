import { OfflineGate } from '@app/self-custodial/components/offline-gate';
import { ActiveWalletStatus } from '@app/types/wallet';
import { render } from '@testing-library/react-native';
import type React from 'react';
import { Text } from 'react-native';

const mockUseActiveWallet = jest.fn();

jest.mock('@app/hooks/use-active-wallet', () => ({
  useActiveWallet: () => mockUseActiveWallet(),
}));

jest.mock('@app/self-custodial/components/payment-offline-notice', () => ({
  PaymentOfflineNotice: () => {
    const { Text } = jest.requireActual<typeof import('react-native')>('react-native');
    return <Text testID="offline-notice">offline</Text>;
  },
}));

const Child: React.FC = () => <Text testID="child">child</Text>;

describe('OfflineGate', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('renders children when the active wallet is custodial (regardless of status)', async () => {
    mockUseActiveWallet.mockReturnValue({
      isSelfCustodial: false,
      status: ActiveWalletStatus.Offline,
    });

    const { getByTestId, queryByTestId } = await render(
      <OfflineGate>
        <Child />
      </OfflineGate>,
    );

    expect(getByTestId('child')).toBeTruthy();
    expect(queryByTestId('offline-notice')).toBeNull();
  });

  it('renders the offline notice when self-custodial + status is Offline', async () => {
    mockUseActiveWallet.mockReturnValue({
      isSelfCustodial: true,
      status: ActiveWalletStatus.Offline,
    });

    const { getByTestId, queryByTestId } = await render(
      <OfflineGate>
        <Child />
      </OfflineGate>,
    );

    expect(getByTestId('offline-notice')).toBeTruthy();
    expect(queryByTestId('child')).toBeNull();
  });

  it('renders children when self-custodial + status is Ready', async () => {
    mockUseActiveWallet.mockReturnValue({
      isSelfCustodial: true,
      status: ActiveWalletStatus.Ready,
    });

    const { getByTestId, queryByTestId } = await render(
      <OfflineGate>
        <Child />
      </OfflineGate>,
    );

    expect(getByTestId('child')).toBeTruthy();
    expect(queryByTestId('offline-notice')).toBeNull();
  });

  it('renders children when self-custodial + status is Loading', async () => {
    mockUseActiveWallet.mockReturnValue({
      isSelfCustodial: true,
      status: ActiveWalletStatus.Loading,
    });

    const { getByTestId, queryByTestId } = await render(
      <OfflineGate>
        <Child />
      </OfflineGate>,
    );

    expect(getByTestId('child')).toBeTruthy();
    expect(queryByTestId('offline-notice')).toBeNull();
  });

  it('keeps children when a settled send bypasses a blocked wallet', async () => {
    mockUseActiveWallet.mockReturnValue({
      isSelfCustodial: true,
      status: ActiveWalletStatus.Offline,
    });

    const { getByTestId, queryByTestId } = await render(
      <OfflineGate bypass>
        <Child />
      </OfflineGate>,
    );

    expect(getByTestId('child')).toBeTruthy();
    expect(queryByTestId('offline-notice')).toBeNull();
  });
});
