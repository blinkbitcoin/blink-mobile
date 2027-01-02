import { isUpdateAvailableOrRequired } from '@app/components/app-update/app-update.logic';

const mobileVersions = [
  null,
  { platform: 'android', currentSupported: 400, minSupported: 300 },
  { platform: 'ios', currentSupported: 500, minSupported: 450 },
];

describe('isUpdateAvailableOrRequired', () => {
  it('reports nothing when the backend returned no versions', () => {
    expect(
      isUpdateAvailableOrRequired({ buildNumber: 1, mobileVersions: null, OS: 'ios' }),
    ).toEqual({ required: false, available: false });
    expect(
      isUpdateAvailableOrRequired({
        buildNumber: 1,
        mobileVersions: undefined,
        OS: 'android',
      }),
    ).toEqual({ required: false, available: false });
  });

  it('compares against the entry for the current platform, skipping null entries', () => {
    expect(
      isUpdateAvailableOrRequired({ buildNumber: 350, mobileVersions, OS: 'android' }),
    ).toEqual({ required: false, available: true });
    expect(isUpdateAvailableOrRequired({ buildNumber: 350, mobileVersions, OS: 'ios' })).toEqual({
      required: true,
      available: true,
    });
  });

  it('treats a build equal to the supported versions as up to date', () => {
    expect(
      isUpdateAvailableOrRequired({ buildNumber: 400, mobileVersions, OS: 'android' }),
    ).toEqual({ required: false, available: false });
  });

  it('strips the android ABI prefix from the build number', () => {
    expect(
      isUpdateAvailableOrRequired({
        buildNumber: 30000350,
        mobileVersions,
        OS: 'android',
      }),
    ).toEqual({ required: false, available: true });
  });

  it('reports nothing when no entry matches the platform', () => {
    // Comparisons against NaN are always false, so an unknown platform never prompts.
    expect(isUpdateAvailableOrRequired({ buildNumber: 1, mobileVersions, OS: 'web' })).toEqual({
      required: false,
      available: false,
    });
  });
});
