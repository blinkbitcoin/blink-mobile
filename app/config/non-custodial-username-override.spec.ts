import { act, renderHook } from '@testing-library/react-native';
import {
  setNonCustodialLightningAddressOverride,
  useNonCustodialLightningAddressOverride,
} from './non-custodial-username-override';

describe('non-custodial-username-override', () => {
  afterEach(async () => {
    await act(async () => {
      setNonCustodialLightningAddressOverride(null);
    });
  });

  it('reads and updates the lightning address override', async () => {
    setNonCustodialLightningAddressOverride('satoshi@blink.sv');
    const { result } = await renderHook(() => useNonCustodialLightningAddressOverride());
    expect(result.current).toBe('satoshi@blink.sv');
  });
});
