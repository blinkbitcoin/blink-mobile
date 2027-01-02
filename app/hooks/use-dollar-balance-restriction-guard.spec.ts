import { renderHook } from '@testing-library/react-native';

const mockUseDollarBalanceGate = jest.fn();
const mockDispatch = jest.fn();
const mockResetAction = { type: 'RESET' };
const mockReset = jest.fn((_arg: unknown) => mockResetAction);

jest.mock('@app/hooks/use-dollar-balance-restricted', () => ({
  useDollarBalanceGate: () => mockUseDollarBalanceGate(),
}));

const mockNavigation = { dispatch: mockDispatch };

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => mockNavigation,
  CommonActions: { reset: (arg: unknown) => mockReset(arg) },
}));

import { useDollarBalanceRestrictionGuard } from '@app/hooks/use-dollar-balance-restriction-guard';

const UNRESTRICTED = { isGated: false, isRegionPending: false };
const REGION_PENDING = { isGated: false, isRegionPending: true };
const RESTRICTED = { isGated: true, isRegionPending: false };

describe('useDollarBalanceRestrictionGuard', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('reports neither a restriction nor a wait when the region allows the screen', async () => {
    mockUseDollarBalanceGate.mockReturnValue(UNRESTRICTED);

    const { result } = await renderHook(() => useDollarBalanceRestrictionGuard());

    expect(result.current).toEqual({ isGated: false, isRegionPending: false });
    expect(mockDispatch).not.toHaveBeenCalled();
    expect(mockReset).not.toHaveBeenCalled();
  });

  it('returns true and dispatches a reset to Primary when restricted', async () => {
    mockUseDollarBalanceGate.mockReturnValue(RESTRICTED);

    const { result } = await renderHook(() => useDollarBalanceRestrictionGuard());

    expect(result.current).toEqual({ isGated: true, isRegionPending: false });
    expect(mockReset).toHaveBeenCalledWith({
      index: 0,
      routes: [{ name: 'Primary' }],
    });
    expect(mockDispatch).toHaveBeenCalledWith(mockResetAction);
  });

  /** Kept apart from the restriction so the caller can render a loader for the wait: a
   *  screen that reads them as one boolean shows a blank area instead. */
  it('reports a wait, not a restriction, while the region is still resolving', async () => {
    mockUseDollarBalanceGate.mockReturnValue(REGION_PENDING);

    const { result } = await renderHook(() => useDollarBalanceRestrictionGuard());

    expect(result.current).toEqual({ isGated: false, isRegionPending: true });
    expect(mockDispatch).not.toHaveBeenCalled();
  });

  it('bounces only once the pending region resolves to a restriction', async () => {
    mockUseDollarBalanceGate.mockReturnValue(REGION_PENDING);
    const { rerender } = await renderHook(() => useDollarBalanceRestrictionGuard());

    expect(mockDispatch).not.toHaveBeenCalled();

    mockUseDollarBalanceGate.mockReturnValue(RESTRICTED);
    await rerender({});

    expect(mockDispatch).toHaveBeenCalledTimes(1);
  });

  it('never bounces when the pending region resolves to no restriction', async () => {
    mockUseDollarBalanceGate.mockReturnValue(REGION_PENDING);
    const { result, rerender } = await renderHook(() => useDollarBalanceRestrictionGuard());

    mockUseDollarBalanceGate.mockReturnValue(UNRESTRICTED);
    await rerender({});

    expect(result.current).toEqual({ isGated: false, isRegionPending: false });
    expect(mockDispatch).not.toHaveBeenCalled();
  });

  it('dispatches exactly once even after re-renders with the same restricted value', async () => {
    mockUseDollarBalanceGate.mockReturnValue(RESTRICTED);

    const { rerender } = await renderHook(() => useDollarBalanceRestrictionGuard());
    await rerender({});

    expect(mockDispatch).toHaveBeenCalledTimes(1);
  });

  it('dispatches when the restriction flips to true after mount', async () => {
    mockUseDollarBalanceGate.mockReturnValue(UNRESTRICTED);
    const { rerender } = await renderHook(() => useDollarBalanceRestrictionGuard());

    expect(mockDispatch).not.toHaveBeenCalled();

    mockUseDollarBalanceGate.mockReturnValue(RESTRICTED);
    await rerender({});

    expect(mockDispatch).toHaveBeenCalledTimes(1);
  });

  /** The migration conversion turns the guard off so a restricted user can empty their
   *  dollar balance instead of being bounced home. */
  it('stays off and never bounces when disabled, even while restricted', async () => {
    mockUseDollarBalanceGate.mockReturnValue(RESTRICTED);

    const { result } = await renderHook(() => useDollarBalanceRestrictionGuard({ enabled: false }));

    expect(result.current).toEqual({ isGated: false, isRegionPending: false });
    expect(mockDispatch).not.toHaveBeenCalled();
  });

  it('stays off when disabled while the region is still resolving', async () => {
    mockUseDollarBalanceGate.mockReturnValue(REGION_PENDING);

    const { result } = await renderHook(() => useDollarBalanceRestrictionGuard({ enabled: false }));

    expect(result.current).toEqual({ isGated: false, isRegionPending: false });
    expect(mockDispatch).not.toHaveBeenCalled();
  });
});
