const getReadableVersion = jest.fn(() => '1.0.0');
const getBuildNumber = jest.fn(() => '1234');
const getTotalMemorySync = jest.fn(() => 8 * 1024 ** 3);
const isLowRamDevice = jest.fn(() => false);

export { getBuildNumber, getReadableVersion, getTotalMemorySync, isLowRamDevice };

export default {
  getReadableVersion,
  getBuildNumber,
  getTotalMemorySync,
  isLowRamDevice,
};
