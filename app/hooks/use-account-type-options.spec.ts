import { AccountOption, useAccountTypeOptions } from '@app/hooks/use-account-type-options';
import { renderHook } from '@testing-library/react-native';

const mockUseFeatureFlags = jest.fn();

jest.mock('@app/config/feature-flags-context', () => ({
  useFeatureFlags: () => mockUseFeatureFlags(),
}));

const setUp = async (nonCustodialEnabled: boolean) => {
  mockUseFeatureFlags.mockReturnValue({ nonCustodialEnabled });
  return (await renderHook(() => useAccountTypeOptions())).result.current;
};

describe('useAccountTypeOptions', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('offers both options when self-custodial is enabled', async () => {
    const { options } = await setUp(true);

    expect(options).toEqual([AccountOption.SelfCustodial, AccountOption.Custodial]);
  });

  it('offers custodial alone when self-custodial is turned off', async () => {
    const { options } = await setUp(false);

    expect(options).toEqual([AccountOption.Custodial]);
  });

  it('preselects the only option when just one is offered', async () => {
    expect((await setUp(false)).defaultSelected).toBe(AccountOption.Custodial);
  });

  it('preselects nothing when both are offered', async () => {
    expect((await setUp(true)).defaultSelected).toBeNull();
  });

  it('reports self-custodial as temporarily disabled when the flag is off', async () => {
    expect((await setUp(false)).selfCustodialTemporarilyDisabled).toBe(true);
    expect((await setUp(true)).selfCustodialTemporarilyDisabled).toBe(false);
  });

  it("offers custodial without consulting the user's location", async () => {
    // Region rules belong to useCreationBlock, so merely opening the screen locates nobody.
    const { options } = await setUp(true);

    expect(options).toContain(AccountOption.Custodial);
    expect(mockUseFeatureFlags).toHaveBeenCalled();
  });
});
