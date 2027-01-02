const getReadableVersion = jest.fn(() => '1.0.0');
const getBuildNumber = jest.fn(() => '1234');
const getInstallerPackageNameSync = jest.fn(() => 'com.android.vending');

export { getBuildNumber, getInstallerPackageNameSync, getReadableVersion };

export default {
  getReadableVersion,
  getBuildNumber,
  getInstallerPackageNameSync,
};
