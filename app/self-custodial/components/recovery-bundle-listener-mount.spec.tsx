import { RecoveryBundleListenerMount } from '@app/self-custodial/components/recovery-bundle-listener-mount';
import { render } from '@testing-library/react-native';

const mockUseRecoveryBundleRefresh = jest.fn();
jest.mock('@app/self-custodial/hooks/use-recovery-bundle-refresh', () => ({
  useRecoveryBundleRefresh: () => mockUseRecoveryBundleRefresh(),
}));

describe('RecoveryBundleListenerMount', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('runs the recovery-bundle refresh listener once per render', async () => {
    await render(<RecoveryBundleListenerMount />);

    expect(mockUseRecoveryBundleRefresh).toHaveBeenCalledTimes(1);
  });

  it('renders null so it contributes no UI to the tree', async () => {
    const { toJSON } = await render(<RecoveryBundleListenerMount />);

    expect(toJSON()).toBeNull();
  });
});
