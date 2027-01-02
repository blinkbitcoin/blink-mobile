/** When the JS bundle started running: imported first by index.js, so this module is
 *  evaluated before anything else and the time is as close to launch as JS can see. */
export const BOOT_START_MS = Date.now();
