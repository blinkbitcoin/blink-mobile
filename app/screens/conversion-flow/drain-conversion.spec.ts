import {
  armMigrationConversion,
  armModeSelectionConversion,
  DrainConversionReturn,
  resetDrainConversionArmed,
  useConsumeDrainConversionArmed,
} from '@app/screens/conversion-flow/drain-conversion';
import { renderHook } from '@testing-library/react-native';

describe('drain conversion arming', () => {
  beforeEach(() => {
    resetDrainConversionArmed();
  });

  it('is not armed by default', async () => {
    const { result } = await renderHook(() => useConsumeDrainConversionArmed());

    expect(result.current).toBeNull();
  });

  it('reads the migration arm with its return destination', async () => {
    armMigrationConversion();

    const { result } = await renderHook(() => useConsumeDrainConversionArmed());

    expect(result.current).toBe(DrainConversionReturn.Migration);
  });

  it('reads the mode-selection arm with its return destination', async () => {
    armModeSelectionConversion();

    const { result } = await renderHook(() => useConsumeDrainConversionArmed());

    expect(result.current).toBe(DrainConversionReturn.ModeSelection);
  });

  /** The flag is one-shot: a later plain conversion never inherits a stale arm. */
  it('clears the flag so the next consumer reads null', async () => {
    armMigrationConversion();
    await renderHook(() => useConsumeDrainConversionArmed());

    const { result } = await renderHook(() => useConsumeDrainConversionArmed());

    expect(result.current).toBeNull();
  });

  /** Consumed once on mount, the value survives re-renders, so a re-focus back onto the
   *  convert screen keeps the drain behavior. */
  it('keeps the armed value across re-renders', async () => {
    armModeSelectionConversion();

    const { result, rerender } = await renderHook(() => useConsumeDrainConversionArmed());
    rerender({});

    expect(result.current).toBe(DrainConversionReturn.ModeSelection);
  });

  /** Teardown drops an arm this instance never consumed (the screen was reused, not remounted),
   *  so the next plain conversion is not promoted into a drain one. */
  it('clears an arm left behind when the consumer unmounts', async () => {
    const { unmount } = await renderHook(() => useConsumeDrainConversionArmed());
    armMigrationConversion();

    unmount();

    const { result } = await renderHook(() => useConsumeDrainConversionArmed());
    expect(result.current).toBeNull();
  });
});
