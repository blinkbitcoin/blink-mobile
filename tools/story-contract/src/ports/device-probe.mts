/** Whether a physical device (not an emulator or simulator) is attached to run on. */
export interface DeviceProbe {
  hasPhysicalDevice(): Promise<boolean>;
}
