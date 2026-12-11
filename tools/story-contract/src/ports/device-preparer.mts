/** Puts a device into the state flows run reliably in; answers how to put it back after. */
export interface DevicePreparer {
  prepare(): Promise<() => Promise<void>>;
}
