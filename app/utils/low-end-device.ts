import { Platform } from 'react-native';
import { getTotalMemorySync, isLowRamDevice } from 'react-native-device-info';

const GB = 1024 ** 3;

/** Below this much RAM a phone is treated as low end. Android phones under 4 GB pair it
 *  with slow GPUs; iPhones under 3 GB are the A9–A11 generation (6s to 8). */
const MIN_MEMORY_BYTES = Platform.OS === 'ios' ? 3 * GB : 4 * GB;

let cached: boolean | undefined;

/** True on phones that stutter through heavy, purely decorative animation (a full-screen
 *  particle burst): Android Go devices and those short on memory. Such an animation is
 *  better skipped than played with dropped frames. Read once: it can't change. */
export const isLowEndDevice = (): boolean => {
  if (cached === undefined) {
    try {
      const memory = getTotalMemorySync();
      // -1 when the platform can't tell: unknown is not low end.
      cached = isLowRamDevice() || (memory > 0 && memory < MIN_MEMORY_BYTES);
    } catch {
      cached = false;
    }
  }
  return cached;
};
